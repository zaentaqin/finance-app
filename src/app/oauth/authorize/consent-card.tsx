'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';

interface ConsentCardProps {
  user: {
    id: string;
    email: string;
    name: string | null;
    role: string;
  };
  oauthParams: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    state?: string;
    scope?: string;
  };
  loginSwitchUrl: string;
}

export default function AuthorizeConsentCard({
  user,
  oauthParams,
  loginSwitchUrl,
}: ConsentCardProps) {
  const [submitting, setSubmitting] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState<string | null>(null);

  let redirectHost = oauthParams.redirectUri;
  try {
    redirectHost = new URL(oauthParams.redirectUri).origin;
  } catch {
    // keep raw
  }

  const handleDecision = async (action: 'approve' | 'deny') => {
    setError(null);
    setSubmitting(action);
    try {
      const response = await fetch('/api/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: oauthParams.clientId,
          redirect_uri: oauthParams.redirectUri,
          code_challenge: oauthParams.codeChallenge,
          code_challenge_method: oauthParams.codeChallengeMethod,
          state: oauthParams.state,
          action,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          window.location.assign(loginSwitchUrl);
          return;
        }
        setError(data.error_description || data.error || 'Otorisasi gagal.');
        setSubmitting(null);
        return;
      }

      if (data.redirectUrl) {
        window.location.assign(data.redirectUrl);
      }
    } catch {
      setError('Terjadi kesalahan jaringan saat memproses otorisasi.');
      setSubmitting(null);
    }
  };

  return (
    <div className="w-full max-w-md relative z-10">
      <div className="text-center mb-6">
        <div className="flex justify-center items-center gap-3 mb-2">
          <Image
            src="/logo.png"
            alt="Koding Keliling"
            width={44}
            height={44}
            className="rounded-xl object-contain"
          />
          <div className="text-left">
            <h1 className="text-xl font-bold text-primary tracking-tight leading-none">
              Finance Reporting
            </h1>
            <p className="text-xs text-on-surface-variant">
              Otorisasi Koneksi MCP
            </p>
          </div>
        </div>
      </div>

      <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 md:p-8 shadow-sm space-y-6">
        <header className="space-y-1">
          <h2 className="text-lg font-semibold text-on-surface">
            Izinkan Akses Asisten AI?
          </h2>
          <p className="text-sm text-on-surface-variant">
            Klien <span className="font-mono text-xs bg-surface px-1.5 py-0.5 rounded">{oauthParams.clientId}</span> meminta akses ke akun Finance Reporting Anda.
          </p>
        </header>

        <div className="bg-surface border border-outline-variant rounded-xl p-4 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Akun aktif</span>
            <span className="font-semibold text-on-surface truncate">
              {user.name || user.email}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Email</span>
            <span className="text-xs text-on-surface truncate">{user.email}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Peran</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              {user.role}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Redirect tujuan</span>
            <span className="text-xs font-mono text-on-surface truncate">
              {redirectHost}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Izin yang diberikan
          </p>
          <ul className="text-sm text-on-surface-variant space-y-1.5 list-disc pl-5">
            <li>Membaca daftar dan ringkasan laporan keuangan sesuai hak akses ({user.role})</li>
            <li>Membuat laporan keuangan baru atas nama akun Anda</li>
          </ul>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-error-container text-on-error-container text-sm">
            {error}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleDecision('deny')}
            className="flex-1 py-2.5 px-4 rounded-xl border border-outline-variant text-sm font-semibold text-on-surface hover:bg-surface transition-colors disabled:opacity-60"
          >
            {submitting === 'deny' ? 'Menolak...' : 'Tolak'}
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleDecision('approve')}
            className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container transition-all active:scale-[0.98] disabled:opacity-60"
          >
            {submitting === 'approve' ? 'Mengizinkan...' : 'Izinkan Akses'}
          </button>
        </div>

        <div className="pt-3 border-t border-outline-variant text-center">
          <Link
            href={loginSwitchUrl}
            className="text-xs text-secondary font-semibold hover:underline"
          >
            Masuk dengan akun lain
          </Link>
        </div>
      </div>
    </div>
  );
}
