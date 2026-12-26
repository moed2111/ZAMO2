import React, { useEffect, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, Copy, CreditCard, ShieldCheck, X } from 'lucide-react';
import type { Game, Lang, PublicConfig } from '../types';
import { ApiError, apiFetch } from '../lib/api';
import { tError } from '../i18n';

interface StoreCheckoutModalProps {
  lang: Lang;
  game: Game;
  publicConfig: PublicConfig;
  onClose: () => void;
  onPurchased: () => Promise<void>;
}

export function StoreCheckoutModal({
  lang,
  game,
  publicConfig,
  onClose,
  onPurchased,
}: StoreCheckoutModalProps) {
  const moyasarActive = publicConfig.paymentGateway.configured;
  const bankEnabled = publicConfig.bankTransfer?.enabled ?? true;
  const [step, setStep] = useState<'review' | 'bank_submitted' | 'gateway_missing' | 'paid'>(
    moyasarActive ? 'review' : bankEnabled ? 'review' : 'gateway_missing'
  );
  const [payMode, setPayMode] = useState<'moyasar' | 'bank'>(moyasarActive ? 'moyasar' : 'bank');
  const [orderId, setOrderId] = useState<string>('');
  const [selectedMethod, setSelectedMethod] = useState<'mada' | 'visa' | 'mastercard' | 'applepay'>('mada');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [missingSecrets, setMissingSecrets] = useState<string[]>(publicConfig.paymentGateway.missingSecrets);

  // Bank transfer form state
  const [senderName, setSenderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [copiedIban, setCopiedIban] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ order: { id: string; status: string } }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({ gameId: game.id }),
        });
        if (!active) return;
        setOrderId(res.order.id);
        if (res.order.status === 'paid') {
          setStep('paid');
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          setError(tError(lang, err.code));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [game.id, lang]);

  const handleProceedMoyasar = async () => {
    if (!orderId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ checkoutUrl: string }>(`/api/orders/${orderId}/initiate-payment`, {
        method: 'POST',
        body: JSON.stringify({ method: selectedMethod }),
      });
      if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'GATEWAY_NOT_CONFIGURED') {
        setMissingSecrets((err.data.missingSecrets as string[]) || []);
        setStep('gateway_missing');
      } else if (err instanceof ApiError) {
        setError(tError(lang, err.code));
      } else {
        setError(tError(lang, undefined));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitBankTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderId) return;
    setLoading(true);
    setError('');
    try {
      await apiFetch(`/api/orders/${orderId}/submit-bank-transfer`, {
        method: 'POST',
        body: JSON.stringify({ senderName, bankName, referenceNumber, notes }),
      });
      setStep('bank_submitted');
      await onPurchased();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(tError(lang, err.code));
      } else {
        setError(tError(lang, undefined));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleServerCheck = async () => {
    if (!orderId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ verified: boolean; status: string }>(`/api/orders/${orderId}/verify`);
      if (res.verified) {
        setStep('paid');
        await onPurchased();
      } else {
        setError(
          lang === 'ar'
            ? 'الطلب ما زال قيد المراجعة. سيتم تفعيل اللعبة بمجرد تأكيد استلام الحوالة أو إتمام الدفع.'
            : 'Order is still under review. The game will unlock as soon as the transfer or payment is confirmed.'
        );
      }
    } catch (err) {
      if (err instanceof ApiError) setError(tError(lang, err.code));
    } finally {
      setLoading(false);
    }
  };

  const title = lang === 'ar' ? game.title_ar : game.title_en;
  const bt = publicConfig.bankTransfer;
  const hasBankAccountConfigured = Boolean(bt?.iban || bt?.accountHolder || bt?.bankName);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'مراجعة الطلب وإتمام الشراء' : 'Order Review & Checkout'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'اللعبة المختارة' : 'Selected Game'}
            </div>
            <div className="font-bold text-base text-slate-900 dark:text-white">{title}</div>
            {orderId && <div className="text-xs font-mono-tabular text-slate-400 mt-0.5">{orderId}</div>}
          </div>
          <div className="text-end">
            <div className="font-mono-tabular text-xl font-extrabold text-sky-600 dark:text-sky-400">
              {game.price_sar} {lang === 'ar' ? 'ر.س' : 'SAR'}
            </div>
            <div className="text-xs text-slate-500">{lang === 'ar' ? 'شراء دائم' : 'Lifetime unlock'}</div>
          </div>
        </div>

        {step === 'review' && (
          <div className="space-y-4">
            {/* Switch between Bank Transfer (temporary while Moyasar activates) and Moyasar */}
            {bankEnabled && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayMode('bank')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    payMode === 'bank'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تحويل بنكي مباشر' : 'Bank Transfer'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayMode('moyasar')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    payMode === 'moyasar'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {moyasarActive
                      ? lang === 'ar'
                        ? 'مدى / Visa / Apple Pay'
                        : 'Mada / Cards'
                      : lang === 'ar'
                        ? 'ميسر (قيد التفعيل)'
                        : 'Moyasar (Activating)'}
                  </span>
                </button>
              </div>
            )}

            {payMode === 'bank' && bankEnabled ? (
              <form onSubmit={handleSubmitBankTransfer} className="space-y-4">
                {!moyasarActive && (
                  <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-800 dark:text-sky-200 leading-relaxed">
                    {lang === 'ar'
                      ? 'لحين اكتمال تفعيل بوابة الدفع الإلكتروني (ميسر)، يمكنك التحويل مباشرة عبر البنك وسيتم الرد عليك وتفعيل اللعبة بأسرع وقت ممكن.'
                      : 'While Moyasar online checkout finishes activation, you can transfer via bank and we will review and unlock your game as fast as possible.'}
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {lang === 'ar' ? 'بيانات الحساب البنكي للتحويل:' : 'Bank Account Details:'}
                  </div>
                  {hasBankAccountConfigured ? (
                    <div className="space-y-1.5 text-slate-600 dark:text-slate-300">
                      {bt?.bankName && (
                        <div>
                          {lang === 'ar' ? 'البنك:' : 'Bank:'}{' '}
                          <span className="font-semibold text-slate-900 dark:text-white">{bt.bankName}</span>
                        </div>
                      )}
                      {bt?.accountHolder && (
                        <div>
                          {lang === 'ar' ? 'اسم المستفيد:' : 'Account Holder:'}{' '}
                          <span className="font-semibold text-slate-900 dark:text-white">{bt.accountHolder}</span>
                        </div>
                      )}
                      {bt?.iban && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono-tabular font-bold text-slate-900 dark:text-white break-all">
                            {bt.iban}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(bt.iban);
                              setCopiedIban(true);
                              setTimeout(() => setCopiedIban(false), 1800);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedIban ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                          </button>
                        </div>
                      )}
                      {bt?.extraNote && <div className="text-slate-500 pt-1">{bt.extraNote}</div>}
                    </div>
                  ) : (
                    <p className="text-amber-600 dark:text-amber-400">
                      {lang === 'ar'
                        ? 'لم يقم مالك المنصة بإدخال رقم الآيبان بعد في لوحة الإدارة. يمكنك إرسال الحوالة أو التواصل عبر صفحة الدعم.'
                        : 'Platform owner has not added IBAN details yet in the Owner Console.'}
                    </p>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {lang === 'ar' ? 'اسم المحوّل (صاحب الحساب)' : 'Sender Name'}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder={lang === 'ar' ? 'مثال: محمد العتيبي' : 'e.g. Mohammed Ali'}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {lang === 'ar' ? 'البنك المحوّل منه (اختياري)' : 'Sender Bank (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder={lang === 'ar' ? 'الراجحي / الأهلي / STC Pay' : 'Al Rajhi / SNB / STC Pay'}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'رقم الحوالة / المرجع البنكي' : 'Transfer Reference Number'}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder={lang === 'ar' ? 'أدخل رقم العملية أو آخر 6 أرقام من المرجع' : 'Enter bank transaction reference'}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'ملاحظات إضافية (اختياري)' : 'Additional Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={lang === 'ar' ? 'وقت التحويل أو أي ملاحظة للإدارة' : 'Transfer time or notes'}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || !orderId}
                  className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Building2 className="w-4 h-4" />
                  <span>
                    {loading
                      ? '...'
                      : lang === 'ar'
                        ? `إرسال تأكيد التحويل (${game.price_sar} ر.س)`
                        : `Submit Bank Transfer (${game.price_sar} SAR)`}
                  </span>
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {lang === 'ar' ? 'وسيلة الدفع (عبر Moyasar)' : 'Payment Method (via Moyasar)'}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        ['mada', 'مدى Mada'],
                        ['visa', 'Visa'],
                        ['mastercard', 'Mastercard'],
                        ['applepay', 'Apple Pay'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedMethod(id)}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          selectedMethod === id
                            ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? 'يتم التحقق من الدفع وتفعيل اللعبة حصرياً من الخادم عبر Webhooks بعد تأكيد بوابة الدفع.'
                      : 'Payment verification and game unlocking happen strictly server-side via signed Webhooks.'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={loading || !orderId}
                  onClick={handleProceedMoyasar}
                  className="w-full py-3 rounded-xl text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>
                    {loading
                      ? '...'
                      : lang === 'ar'
                        ? `متابعة الدفع (${game.price_sar} ر.س)`
                        : `Proceed to Pay (${game.price_sar} SAR)`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {step === 'bank_submitted' && (
          <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-sky-900 dark:text-sky-100">
                  {lang === 'ar' ? 'تم استلام بيانات التحويل البنكي!' : 'Bank Transfer Details Submitted!'}
                </h3>
                <p className="text-xs text-sky-800 dark:text-sky-300 leading-relaxed">
                  {lang === 'ar'
                    ? 'شكراً لك! سيقوم فريق ZAMO بمطابقة الحوالة والرد عليك وتفعيل اللعبة في مكتبتك بأسرع وقت ممكن.'
                    : 'Thank you! ZAMO will verify your transfer and unlock the game in your library as fast as possible.'}
                </p>
                {orderId && (
                  <div className="text-xs font-mono-tabular text-sky-900 dark:text-sky-200">
                    {lang === 'ar' ? 'رقم الطلب:' : 'Order ID:'} {orderId} · {lang === 'ar' ? 'المرجع:' : 'Ref:'}{' '}
                    {referenceNumber}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleServerCheck}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 cursor-pointer"
            >
              {lang === 'ar' ? 'تحديث حالة الطلب الآن' : 'Refresh Order Status'}
            </button>
          </div>
        )}

        {step === 'gateway_missing' && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  {lang === 'ar' ? 'بوابة ميسر للدفع قيد التفعيل حالياً' : 'Moyasar Payment Gateway Under Activation'}
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  {lang === 'ar'
                    ? publicConfig.moyasarPendingInstructionsAr ||
                      'بوابة ميسر بانتظار اكتمال التفعيل ومفاتيح التاجر الرسمية في الخادم.'
                    : publicConfig.moyasarPendingInstructionsEn ||
                      'Moyasar gateway is awaiting merchant activation and official server Secrets.'}
                </p>
                {orderId && (
                  <div className="text-xs font-mono-tabular text-amber-900 dark:text-amber-100">
                    {lang === 'ar' ? 'رقم طلبك:' : 'Order ID:'} {orderId}
                  </div>
                )}
                <div className="text-[11px] font-mono-tabular text-amber-700 dark:text-amber-400 pt-0.5">
                  {missingSecrets.join(' · ') || 'MOYASAR_SECRET_KEY · MOYASAR_PUBLISHABLE_KEY · MOYASAR_WEBHOOK_SECRET'}
                </div>
              </div>
            </div>

            {bankEnabled && (
              <button
                type="button"
                onClick={() => {
                  setPayMode('bank');
                  setStep('review');
                }}
                className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 cursor-pointer"
              >
                {lang === 'ar' ? 'الدفع عبر التحويل البنكي المباشر' : 'Pay via Direct Bank Transfer Instead'}
              </button>
            )}

            <button
              type="button"
              onClick={handleServerCheck}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-amber-900 dark:text-amber-100 bg-amber-200/70 dark:bg-amber-900/60 hover:bg-amber-200 cursor-pointer"
            >
              {lang === 'ar' ? 'إعادة التحقق من حالة الطلب من الخادم' : 'Re-verify Order Status from Server'}
            </button>
          </div>
        )}

        {step === 'paid' && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              {lang === 'ar'
                ? 'تم تأكيد الدفع وإضافة اللعبة إلى مكتبتك بنجاح!'
                : 'Payment verified and game unlocked in your library!'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
