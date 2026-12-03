const SYSTEM_NAME = 'Sistema de Vacaciones';

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const validity = (hours) => (hours === 1 ? '1 hora' : `${hours} horas`);

const badge = (company) =>
  company?.logo
    ? `<img src="${escapeHtml(company.logo)}" alt="${escapeHtml(company.name)}" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:50%;background:#ffffff;object-fit:contain;">`
    : '<div style="width:56px;height:56px;border-radius:50%;background:#2563eb;color:#ffffff;font:700 18px/56px Arial,sans-serif;text-align:center;letter-spacing:1px;">SV</div>';

const html = ({ user, company, link, hours }) => `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:#0f3556;padding:28px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="color:#ffffff;font-size:15px;letter-spacing:1.5px;text-transform:uppercase;line-height:1.5;">
              ${escapeHtml(company?.name ?? SYSTEM_NAME)}
              ${company ? `<div style="margin-top:6px;color:#7f9bb5;font-size:11px;font-weight:700;">${SYSTEM_NAME}</div>` : ''}
            </td>
            <td width="56" align="right">${badge(company)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:40px;">
        <h1 style="margin:0 0 24px;font-size:26px;font-weight:400;">Restablece tu contraseña</h1>
        <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#52525b;">
          Recibimos una solicitud para restablecer la contraseña de la cuenta asociada a
          <strong style="color:#1d4ed8;">${escapeHtml(user.email)}</strong>.
          Si no realizaste esta solicitud, puedes ignorar este correo; tu contraseña no cambiará.
        </p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 32px;background:#2563eb;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:6px;">Restablecer contraseña</a>
        <p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#71717a;">
          O copia y pega este enlace en tu navegador:<br>
          <a href="${escapeHtml(link)}" style="color:#52525b;word-break:break-all;">${escapeHtml(link)}</a>
        </p>
        <p style="margin:24px 0 0;font-size:13px;color:#a1a1aa;">
          Este enlace es válido por <strong>${validity(hours)}</strong> y solo puede usarse una vez.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.6;color:#a1a1aa;">
        ${SYSTEM_NAME}${company ? ` · ${escapeHtml(company.name)}` : ''}
      </td>
    </tr>
  </table>
</body>
</html>`;

const text = ({ user, link, hours }) =>
  [
    `Hola ${user.username},`,
    '',
    'Recibimos una solicitud para restablecer tu contraseña del Sistema de Vacaciones. Abre este enlace para elegir una nueva:',
    '',
    link,
    '',
    `El enlace es válido por ${validity(hours)} y solo puede usarse una vez.`,
    'Si no realizaste esta solicitud, ignora este correo; tu contraseña no cambiará.',
  ].join('\n');

const resetEmail = (data) => ({
  to: data.user.email,
  subject: 'Restablece tu contraseña del Sistema de Vacaciones',
  text: text(data),
  html: html(data),
});

module.exports = { resetEmail };
