import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

export function openMail({ from, client = new SESv2Client({}) }) {
  return {
    send: ({ to, subject, text }) => client.send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: to },
      Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' } } } },
    })),
  };
}
