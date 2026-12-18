'use client';
import { useState } from 'react';
export function WhatsApp() {
  const [phone, setPhone] = useState(''),
    [message, setMessage] = useState(''),
    [consent, setConsent] = useState(false);
  const digits = phone.replace(/[ +()-]/g, '');
  return (
    <div className="glass-panel max-w-2xl p-5 space-y-4">
      <p>
        Prepare one message for an opted-in recipient. Review and send it
        yourself in WhatsApp.
      </p>
      <label className="block">
        International number
        <input
          type="tel"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setConsent(false);
          }}
          placeholder="+880…"
        />
      </label>
      <label className="block">
        Message
        <textarea
          rows={5}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <label className="block">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />{' '}
        This recipient agreed to receive WhatsApp messages.
      </label>
      {consent && /^[1-9]\d{7,14}$/.test(digits) && message.trim() ? (
        <a
          className="erp-btn-primary"
          target="_blank"
          rel="noopener noreferrer"
          href={
            'https://wa.me/' + digits + '?text=' + encodeURIComponent(message)
          }
        >
          Review in WhatsApp
        </a>
      ) : (
        <p>Enter the country code, number, message and consent.</p>
      )}
    </div>
  );
}
