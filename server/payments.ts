import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, logAudit } from './security.ts';

export interface PaymentGatewayStatus {
  configured: boolean;
  provider: 'moyasar';
  supportedMethods: Array<'mada' | 'visa' | 'mastercard' | 'applepay'>;
  publishableKey: string | null;
  webhookConfigured: boolean;
  missingSecrets: string[];
}

export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  const secretKey = process.env.MOYASAR_SECRET_KEY?.trim() || '';
  const publishableKey = process.env.MOYASAR_PUBLISHABLE_KEY?.trim() || '';
  const webhookSecret = process.env.MOYASAR_WEBHOOK_SECRET?.trim() || '';

  const missingSecrets: string[] = [];
  if (!secretKey) missingSecrets.push('MOYASAR_SECRET_KEY');
  if (!publishableKey) missingSecrets.push('MOYASAR_PUBLISHABLE_KEY');
  if (!webhookSecret) missingSecrets.push('MOYASAR_WEBHOOK_SECRET');

  return {
    configured: Boolean(secretKey && publishableKey && webhookSecret),
    provider: 'moyasar',
    supportedMethods: ['mada', 'visa', 'mastercard', 'applepay'],
    publishableKey: publishableKey || null,
    webhookConfigured: Boolean(webhookSecret),
    missingSecrets,
  };
}

export function verifyMoyasarWebhookSignature(rawBody: string | Buffer, signatureHeader: string | undefined): boolean {
  const secret = process.env.MOYASAR_WEBHOOK_SECRET?.trim() || '';
  if (!secret || !signatureHeader) return false;

  const computed = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, '');
  const a = Buffer.from(cleanSig);
  const b = Buffer.from(computed);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyBankWebhookSignature(rawBody: string | Buffer, signatureHeader: string | undefined): {
  configured: boolean;
  valid: boolean;
} {
  const secret = process.env.BANK_WEBHOOK_SECRET?.trim() || '';
  if (!secret) return { configured: false, valid: false };
  if (!signatureHeader) return { configured: true, valid: false };

  const computed = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, '');
  const a = Buffer.from(cleanSig);
  const b = Buffer.from(computed);
  if (a.length !== b.length) return { configured: true, valid: false };
  return { configured: true, valid: crypto.timingSafeEqual(a, b) };
}

export async function createMoyasarInvoice(params: {
  orderId: string;
  amountSar: number;
  description: string;
  callbackUrl: string;
  successUrl: string;
}): Promise<{ invoiceId: string; checkoutUrl: string }> {
  const secretKey = process.env.MOYASAR_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error('GATEWAY_NOT_CONFIGURED');
  }

  const authHeader = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');
  const response = await fetch('https://api.moyasar.com/v1/invoices', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountSar * 100,
      currency: 'SAR',
      description: params.description,
      callback_url: params.callbackUrl,
      success_url: params.successUrl,
      metadata: {
        order_id: params.orderId,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`MOYASAR_API_ERROR: ${response.status} ${errText}`);
  }

  const data = (await response.json()) as { id: string; url: string };
  return {
    invoiceId: data.id,
    checkoutUrl: data.url,
  };
}

export async function fetchMoyasarPaymentFromGateway(providerPaymentId: string): Promise<{
  id: string;
  status: string;
  amount: number;
  currency: string;
  method?: string;
  metadata?: Record<string, unknown>;
} | null> {
  const secretKey = process.env.MOYASAR_SECRET_KEY?.trim();
  if (!secretKey) return null;

  const authHeader = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');
  const response = await fetch(`https://api.moyasar.com/v1/payments/${encodeURIComponent(providerPaymentId)}`, {
    method: 'GET',
    headers: { Authorization: authHeader },
  });

  if (!response.ok) return null;
  const data = (await response.json()) as {
    id: string;
    status: string;
    amount: number;
    currency: string;
    source?: { type?: string };
    metadata?: Record<string, unknown>;
  };

  return {
    id: data.id,
    status: data.status,
    amount: data.amount,
    currency: data.currency,
    method: data.source?.type || 'mada',
    metadata: data.metadata,
  };
}

export interface FulfillResult {
  fulfilled: boolean;
  alreadyPaid: boolean;
  reason?: string;
}

export function verifyAndFulfillOrder(
  db: DatabaseSync,
  params: {
    orderId: string;
    providerPaymentId: string;
    amountHalalas: number;
    currency: string;
    paymentMethod: string;
    rawPayload: string;
    source: 'webhook' | 'gateway_api_check';
  }
): FulfillResult {
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const order = db
      .prepare('SELECT id, user_id, game_id, amount_sar, currency, status FROM orders WHERE id = ?')
      .get(params.orderId) as
      | {
          id: string;
          user_id: string;
          game_id: string;
          amount_sar: number;
          currency: string;
          status: string;
        }
      | undefined;

    if (!order) {
      db.exec('ROLLBACK;');
      return { fulfilled: false, alreadyPaid: false, reason: 'ORDER_NOT_FOUND' };
    }

    const duplicatePayment = db
      .prepare('SELECT id, order_id, status FROM payments WHERE provider_payment_id = ?')
      .get(params.providerPaymentId) as { id: string; order_id: string; status: string } | undefined;

    if (duplicatePayment && duplicatePayment.status === 'verified_paid') {
      db.exec('COMMIT;');
      return { fulfilled: true, alreadyPaid: true };
    }

    if (order.status === 'paid') {
      db.exec('COMMIT;');
      return { fulfilled: true, alreadyPaid: true };
    }

    if (params.currency.toUpperCase() !== order.currency.toUpperCase()) {
      db.exec('ROLLBACK;');
      return { fulfilled: false, alreadyPaid: false, reason: 'CURRENCY_MISMATCH' };
    }

    const expectedHalalas = Math.round(order.amount_sar * 100);
    if (params.amountHalalas !== expectedHalalas) {
      db.exec('ROLLBACK;');
      return { fulfilled: false, alreadyPaid: false, reason: 'AMOUNT_MISMATCH' };
    }

    db.prepare(
      `INSERT INTO payments (
        id, order_id, provider, provider_payment_id, payment_method,
        amount_halalas, currency, status, raw_webhook_payload, verified_at, created_at
      ) VALUES (?, ?, 'moyasar', ?, ?, ?, ?, 'verified_paid', ?, ?, ?)`
    ).run(
      generateId('pay'),
      order.id,
      params.providerPaymentId,
      params.paymentMethod || 'mada',
      params.amountHalalas,
      params.currency.toUpperCase(),
      params.rawPayload,
      now,
      now
    );

    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run('paid', now, order.id);

    const existingOwnership = db
      .prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?')
      .get(order.user_id, order.game_id) as { id: string } | undefined;

    if (!existingOwnership) {
      db.prepare(
        `INSERT INTO user_games (id, user_id, game_id, acquisition_type, order_id, granted_at)
         VALUES (?, ?, ?, 'purchased', ?, ?)`
      ).run(generateId('ug'), order.user_id, order.game_id, order.id, now);

      db.prepare('UPDATE games SET purchase_count = purchase_count + 1 WHERE id = ?').run(order.game_id);
    }

    logAudit(db, order.user_id, 'order_payment_verified', 'order', order.id, {
      providerPaymentId: params.providerPaymentId,
      source: params.source,
      amountSar: order.amount_sar,
    });

    db.exec('COMMIT;');
    return { fulfilled: true, alreadyPaid: false };
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}
