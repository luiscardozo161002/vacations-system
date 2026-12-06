const config = require('../config');

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const hoursLabel = (hours) => (hours === 1 ? '1 hora' : `${hours} horas`);

class EmailLayout {
  constructor(brand) {
    this.brand = brand;
  }

  badge(company) {
    if (company?.logo) {
      return `<img src="${escapeHtml(company.logo)}" alt="${escapeHtml(company.name)}" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:50%;background:#ffffff;object-fit:contain;">`;
    }
    return `<div style="width:56px;height:56px;border-radius:50%;background:${this.brand.accent};color:#ffffff;font:700 18px/56px Arial,sans-serif;text-align:center;letter-spacing:1px;">${escapeHtml(this.brand.badge)}</div>`;
  }

  render({ company, title, intro, details = '', button, note }) {
    const { name, color, accent } = this.brand;
    return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="background:${color};padding:28px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="color:#ffffff;font-size:15px;letter-spacing:1.5px;text-transform:uppercase;line-height:1.5;">
              ${escapeHtml(company?.name ?? name)}
              ${company ? `<div style="margin-top:6px;color:#7f9bb5;font-size:11px;font-weight:700;">${escapeHtml(name)}</div>` : ''}
            </td>
            <td width="56" align="right">${this.badge(company)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:40px;">
        <h1 style="margin:0 0 24px;font-size:26px;font-weight:400;">${title}</h1>
        <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#52525b;">${intro}</p>
        ${details}
        <a href="${escapeHtml(button.url)}" style="display:inline-block;padding:14px 32px;background:${accent};color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:6px;">${button.label}</a>
        <p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#71717a;">
          O copia y pega este enlace en tu navegador:<br>
          <a href="${escapeHtml(button.url)}" style="color:#52525b;word-break:break-all;">${escapeHtml(button.url)}</a>
        </p>
        <p style="margin:24px 0 0;font-size:13px;color:#a1a1aa;">${note}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.6;color:#a1a1aa;">
        ${escapeHtml(name)}${company ? ` · ${escapeHtml(company.name)}` : ''}
      </td>
    </tr>
  </table>
</body>
</html>`;
  }
}

class Emails {
  constructor(layout) {
    this.layout = layout;
    this.systemName = layout.brand.name;
  }

  credentials(rows) {
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px;background:#f4f4f5;border-radius:6px;width:100%;">
  ${rows
    .map(
      ([label, value, mono]) => `<tr>
    <td style="padding:12px 20px;font-size:13px;color:#71717a;">${label}</td>
    <td style="padding:12px 20px;font-size:15px;font-weight:700;${mono ? 'font-family:Consolas,monospace;letter-spacing:1px;' : ''}">${escapeHtml(value)}</td>
  </tr>`
    )
    .join('')}
</table>`;
  }

  reset({ user, company, link, hours }) {
    return {
      to: user.email,
      subject: `Restablece tu contraseña del ${this.systemName}`,
      text: [
        `Hola ${user.username},`,
        '',
        `Recibimos una solicitud para restablecer tu contraseña del ${this.systemName}. Abre este enlace para elegir una nueva:`,
        '',
        link,
        '',
        `El enlace es válido por ${hoursLabel(hours)} y solo puede usarse una vez.`,
        'Si no realizaste esta solicitud, ignora este correo; tu contraseña no cambiará.',
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Restablece tu contraseña',
        intro: `Recibimos una solicitud para restablecer la contraseña de la cuenta asociada a <strong style="color:#1d4ed8;">${escapeHtml(user.email)}</strong>. Si no realizaste esta solicitud, puedes ignorar este correo; tu contraseña no cambiará.`,
        button: { label: 'Restablecer contraseña', url: link },
        note: `Este enlace es válido por <strong>${hoursLabel(hours)}</strong> y solo puede usarse una vez.`,
      }),
    };
  }

  reviewRequest({ reviewer, employeeName, reason, range, amount, company, link }) {
    return {
      to: reviewer.email,
      subject: `Nueva solicitud de ${employeeName}`,
      text: [
        `Hola ${reviewer.username},`,
        '',
        `${employeeName} envió una solicitud de aviso de ausencia que espera tu revisión:`,
        '',
        `Motivo: ${reason}`,
        `Fechas: ${range}`,
        `Tiempo: ${amount}`,
        '',
        `Revísala para aprobarla o rechazarla: ${link}`,
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Tienes una solicitud por revisar',
        intro: `Hola <strong>${escapeHtml(reviewer.username)}</strong>, <strong>${escapeHtml(employeeName)}</strong> envió una solicitud de aviso de ausencia que espera tu revisión:`,
        details: this.credentials([
          ['Motivo', reason],
          ['Fechas', range],
          ['Tiempo', amount],
        ]),
        button: { label: 'Revisar solicitud', url: link },
        note: 'Solo recibes este aviso de los empleados de las sedes que tienes a cargo.',
      }),
    };
  }

  access({ employeeName, account, temporaryPassword, vacationPeriod, expiresAt, company, link }) {
    const periodLine = vacationPeriod && `Tu periodo de vacaciones va del ${vacationPeriod.start} al ${vacationPeriod.end}.`;
    return {
      to: account.email,
      subject: `Tu acceso al ${this.systemName}`,
      text: [
        `Hola ${employeeName},`,
        '',
        `Te dimos acceso al ${this.systemName}. Entra con estos datos:`,
        '',
        `Correo: ${account.email}`,
        `Usuario: ${account.username}`,
        `Contraseña temporal: ${temporaryPassword}`,
        '',
        ...(periodLine ? [periodLine, ''] : []),
        link,
        '',
        `El sistema te pedirá crear una contraseña nueva al entrar. Hazlo antes del ${expiresAt}; después la temporal vence y tendrás que pedir otro acceso a Recursos Humanos.`,
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Ya tienes acceso al sistema',
        intro: `Hola <strong>${escapeHtml(employeeName)}</strong>, te dimos acceso al ${escapeHtml(this.systemName)}. Entra con estos datos:`,
        details: this.credentials([
          ['Correo', account.email],
          ['Usuario', account.username],
          ['Contraseña temporal', temporaryPassword, true],
        ]),
        button: { label: 'Iniciar sesión', url: link },
        note: `${periodLine ? `${escapeHtml(periodLine)} ` : ''}El sistema te pedirá crear una contraseña nueva al entrar. Hazlo antes del <strong>${escapeHtml(expiresAt)}</strong>; después la temporal vence y tendrás que pedir otro acceso a Recursos Humanos.`,
      }),
    };
  }
}

module.exports = { emails: new Emails(new EmailLayout(config.mail.brand)), Emails, EmailLayout };
