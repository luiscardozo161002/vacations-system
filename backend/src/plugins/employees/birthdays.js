const db = require('../../db');
const notifier = require('../../lib/notify');
const mailer = require('../../lib/mailer');
const { emails } = require('../../lib/emails');
const authRepository = require('../auth/repository');

class Birthdays {
  findCelebrating(day) {
    return db('employees as e')
      .join('users as u', 'u.employee_id', 'e.employee_id')
      .where('e.status', 'active')
      .where('u.status', 'active')
      .whereRaw("to_char(e.birth_date, 'MM-DD') = ?", [day.slice(5)])
      .select('e.employee_name', 'u.user_id', 'u.email');
  }

  async greet(person, day) {
    const inserted = await notifier.send({
      user_id: person.user_id,
      kind: 'birthday',
      reference: day,
      title: '¡Feliz cumpleaños!',
      body: 'Recibe un abrazo de parte de la empresa.',
      link: '/',
    });
    if (inserted.length === 0) return false;

    await this.email(person);
    return true;
  }

  async email(person) {
    if (!mailer.canDeliver) return;

    try {
      await mailer.send(
        emails.birthday({
          to: person.email,
          employeeName: person.employee_name,
          company: await authRepository.companyOf(person.user_id),
        })
      );
    } catch (err) {
      console.error('Could not send the birthday email', err);
    }
  }

  async run(day) {
    let greeted = 0;
    for (const person of await this.findCelebrating(day)) {
      if (await this.greet(person, day)) greeted += 1;
    }
    return greeted;
  }
}

module.exports = new Birthdays();
