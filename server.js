import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';

const app = express();

// ----- CORS (locked by env) -----
const isProd = process.env.NODE_ENV === 'production';

// Comma-separated origins, e.g.
// FRONTEND_ORIGINS="https://yourlibertyconsulting.com, https://www.yourlibertyconsulting.com"
const prodOrigins = (process.env.FRONTEND_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

// Allow localhost only outside production for dev testing
const devOrigins = [
  'http://localhost:5500',
  'http://127.0.0.1:5500'
];

const allowedOrigins = new Set(isProd ? prodOrigins : [...prodOrigins, ...devOrigins]);

app.use(cors({
  origin(origin, cb) {
    // allow non-browser/no-Origin requests (curl, health checks, server-to-server)
    if (!origin) return cb(null, true);
    if (allowedOrigins.has(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS: ' + origin));
  },
  methods: ['POST', 'OPTIONS', 'GET'],
  allowedHeaders: ['Content-Type'],
  maxAge: 86400 // cache preflight for 1 day
}));

app.use(express.json());

// ----- Health check -----
app.get('/api/health', (req, res) => res.json({ ok: true }));

// ----- Mailer -----
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false, // true if using port 465
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

// Preflight for CORS
app.options('/api/lead', (req, res) => res.sendStatus(204));

// ----- Lead submission -----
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

// ----- Start server -----
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
