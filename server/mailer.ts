export function isMailerConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; mode: 'resend' | 'unconfigured' }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!apiKey || !from) {
    console.info(`[ZAMO Mailer - Unconfigured] To: ${params.to} | Subject: ${params.subject}`);
    return { delivered: false, mode: 'unconfigured' };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`RESEND_ERROR: ${response.status} ${errText}`);
  }

  return { delivered: true, mode: 'resend' };
}
