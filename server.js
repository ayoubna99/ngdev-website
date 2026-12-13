import express from "express";
import bodyParser from "body-parser";
import nodemailer from "nodemailer";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// The app runs straight from the Git folder, so only the website itself is public:
// no source files, package files, build tools, dependencies or dotfiles.
const PRIVATE = /^\/(?:server\.js|package(?:-lock)?\.json|tools(?:\/|$)|node_modules(?:\/|$)|\.)/i;
app.use((req, res, next) => (PRIVATE.test(req.path) ? res.status(404).end() : next()));

// Static files — served from repo root (no /public subfolder)
app.use(express.static(path.join(__dirname), { dotfiles: "deny" }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// POST /send-email
app.post("/send-email", async (req, res) => {
  const { name, email, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ ok: false, error: "Missing fields" });
  }

  const transporter = nodemailer.createTransport({
    host: "mail.ngdev.org",
    port: 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    // never leave the visitor waiting on "Sending..." if the mail server is slow
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const mailOptions = {
    // send from our own mailbox (the mail server rejects other senders); replies go to the visitor
    from: `"ngdev.org contact form" <${process.env.SMTP_USER}>`,
    replyTo: email,
    to: process.env.SMTP_USER,
    subject: `New message from ${String(name).slice(0, 80)} (ngdev.org)`,
    text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
  };

  try {
    await transporter.sendMail(mailOptions);
    res.json({ ok: true });
  } catch (error) {
    console.error("Error sending email:", error);
    res.status(500).json({ ok: false, error: "Failed to send" });
  }
});

// Catch-all — serve index.html for any unmatched route
app.get("/{*path}", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
