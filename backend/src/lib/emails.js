const config = require('../config');

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const NO_REPLY_NOTE = 'Este correo es automático; por favor no lo respondas.';

const hoursLabel =(hours) => (hours === 1 ? '1 hora' : `${hours} horas`);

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

  button({ url, label }, accent) {
    return `<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 32px;background:${accent};color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:6px;">${label}</a>
        <p style="margin:28px 0 0;font-size:13px;line-height:1.6;color:#71717a;">
          O copia y pega este enlace en tu navegador:<br>
          <a href="${escapeHtml(url)}" style="color:#52525b;word-break:break-all;">${escapeHtml(url)}</a>
        </p>`;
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
        ${button ? this.button(button, accent) : ''}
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

  requestApproved({ to, employeeName, reason, range, amount, company, link }) {
    const pickup = 'También puedes pasar al área de Recursos Humanos a recogerlo.';
    return {
      to,
      subject: 'Tu solicitud fue aprobada',
      text: [
        `Hola ${employeeName},`,
        '',
        'Tu solicitud de aviso de ausencia fue aprobada:',
        '',
        `Motivo: ${reason}`,
        `Fechas: ${range}`,
        `Tiempo: ${amount}`,
        '',
        `Revisa tu permiso en PDF en la plataforma: ${link}`,
        pickup,
        '',
        NO_REPLY_NOTE,
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Tu solicitud fue aprobada',
        intro: `Hola <strong>${escapeHtml(employeeName)}</strong>, tu solicitud de aviso de ausencia fue aprobada. Revisa tu permiso en PDF en la plataforma. ${pickup}`,
        details: this.credentials([
          ['Motivo', reason],
          ['Fechas', range],
          ['Tiempo', amount],
        ]),
        button: { label: 'Ver mi permiso', url: link },
        note: NO_REPLY_NOTE,
      }),
    };
  }

  vacationExpiring({ to, employeeName, left, date, company, link }) {
    return {
      to,
      subject: 'Tus vacaciones están por vencer',
      text: [
        `Hola ${employeeName},`,
        '',
        `Te quedan ${left} de vacaciones y vencen el ${date}. Lo que no uses se pierde.`,
        '',
        `Pide tus días aquí: ${link}`,
        '',
        NO_REPLY_NOTE,
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Tus vacaciones están por vencer',
        intro: `Hola <strong>${escapeHtml(employeeName)}</strong>, te quedan <strong>${escapeHtml(left)}</strong> de vacaciones y vencen el <strong>${escapeHtml(date)}</strong>. Lo que no uses se pierde.`,
        button: { label: 'Pedir mis vacaciones', url: link },
        note: NO_REPLY_NOTE,
      }),
    };
  }

  vacationOpened({ to, employeeName, days, start, end, company, link }) {
    return {
      to,
      subject: 'Ya puedes usar tus vacaciones',
      text: [
        `Hola ${employeeName},`,
        '',
        `Hoy se abrió tu periodo de vacaciones: tienes ${days} del ${start} al ${end}.`,
        '',
        `Pide tus días aquí: ${link}`,
        '',
        NO_REPLY_NOTE,
      ].join('\n'),
      html: this.layout.render({
        company,
        title: 'Ya puedes usar tus vacaciones',
        intro: `Hola <strong>${escapeHtml(employeeName)}</strong>, hoy se abrió tu periodo de vacaciones: tienes <strong>${escapeHtml(days)}</strong> del <strong>${escapeHtml(start)}</strong> al <strong>${escapeHtml(end)}</strong>.`,
        button: { label: 'Pedir mis vacaciones', url: link },
        note: NO_REPLY_NOTE,
      }),
    };
  }

  birthday({ to, employeeName, company }) {
    const companyName = company?.name ?? this.systemName;
    return {
      to,
      subject: '¡Feliz cumpleaños!',
      text: [`¡Feliz cumpleaños, ${employeeName}!`, '', `De parte de ${companyName} te deseamos un día excelente.`, '', NO_REPLY_NOTE].join('\n'),
      html: this.layout.render({
        company,
        title: `¡Feliz cumpleaños, ${escapeHtml(employeeName)}!`,
        intro: `De parte de <strong>${escapeHtml(companyName)}</strong> te deseamos un día excelente.`,
        note: NO_REPLY_NOTE,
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
