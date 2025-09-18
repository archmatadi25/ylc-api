import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';

const app = express();

// ----- CORS -----
// Allow localhost during dev; set FRONTEND_ORIGIN in Render for prod, e.g.
// FRONTEND_ORIGIN=https://your-netlify-site.netlify.app
const allowed = new Set([
  'http://localhost:5500',            // VS Code Live Server
  'http://127.0.0.1:5500',
  process.env.FRONTEND_ORIGIN || ''   // your production site
].filter(Boolean));

app.use(cors({
  origin: (origin, cb) => {
    // allow same-origin/non-browser requests (e.g., curl, Render health checks)
    if (!origin || allowed.has(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  },
  methods: ['POST', 'OPTIONS', 'GET'],
}));

app.use(express.json());

// ----- Health check -----
app.get('/api/health', (req, res) => res.json({ ok: true }));

// ----- Mailer -----
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false, // set to true if you switch to port 465
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

// Optional: verify SMTP at startup (helpful in Render logs)
// transporter.verify().then(()=>console.log('SMTP ready')).catch(err=>console.error('SMTP error', err));

app.options('/api/lead', (req, res) => res.sendStatus(204)); // CORS preflight

app.post('/api/lead', async (req, res) => {
  try {
    const { name, email, phone, service, date, time, message } = req.body || {};
    if (!name || !email || !service || !date || !time || !message) {
      return res.status(400).json({ ok: false, error: 'Missing required fields.' });
    }

    const when = `${date} at ${time}`;

    // Internal notification
    const internalText =
`New consultation request:

Name: ${name}
Email: ${email}
Phone: ${phone || '(not provided)'}
Service: ${service}
Preferred: ${when}

Message:
${message}
`;

    // Client autoresponder
    const clientSubject = `We received your request — Your Liberty Consulting`;
    const clientText =
`Hi ${name},

Thanks for reaching out to Your Liberty Consulting. We’ve received your request for a free initial consultation.

• Service: ${service}
• Preferred time: ${when}

We’ll contact you shortly by email or phone to confirm the appointment.
If you have urgent questions, call (612) 470-6846 or reply to this email.

— Your Liberty Consulting
easyvisa2liberia@gmail.com
(612) 470-6846
`;

    await Promise.all([
      transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: process.env.BUSINESS_INBOX || 'easyvisa2liberia@gmail.com',
        replyTo: email,
        subject: `Free Consultation Request — ${service}`,
        text: internalText
      }),
      transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: email,
        subject: clientSubject,
        text: clientText
      })
    ]);

    res.json({ ok: true });
  } catch (err) {
    console.error('Lead error:', err);
    res.status(500).json({ ok: false, error: 'Email send failed.' });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));