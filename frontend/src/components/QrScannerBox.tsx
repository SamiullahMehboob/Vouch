"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { Camera, Keyboard } from "lucide-react";

const QrScanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((m) => m.Scanner),
  { ssr: false }
);

export function QrScannerBox({
  onResult,
  placeholder = "Paste QR JSON or ID...",
  label = "Manual / QR Entry",
  inputTestId = "qr-manual-input",
  submitTestId = "qr-manual-submit",
}: {
  onResult: (value: string) => void;
  placeholder?: string;
  label?: string;
  inputTestId?: string;
  submitTestId?: string;
}) {
  const [showCamera, setShowCamera] = useState(false);
  const [manualValue, setManualValue] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualValue.trim();
    if (!trimmed) return;
    onResult(trimmed);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-borderc bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          {label}
        </span>
        <button
          type="button"
          onClick={() => {
            setCameraError(null);
            setShowCamera((v) => !v);
          }}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-borderc bg-elevated px-3 py-1 text-xs font-medium text-ink transition hover:border-orange-500"
        >
          {showCamera ? (
            <>
              <Keyboard className="h-3.5 w-3.5" />
              Manual entry
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" />
              Scan with camera
            </>
          )}
        </button>
      </div>

      {showCamera && (
        <div className="overflow-hidden rounded-xl border border-borderc bg-black">
          <QrScanner
            onScan={(detected) => {
              const first = detected?.[0]?.rawValue;
              if (first) {
                setShowCamera(false);
                onResult(first);
              }
            }}
            onError={(err) => {
              setCameraError(
                err instanceof Error ? err.message : "Camera unavailable"
              );
            }}
          />
          {cameraError && (
            <p className="bg-amber-950/80 px-3 py-2 text-xs text-amber-200">
              {cameraError} — use manual entry below.
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={manualValue}
          onChange={(e) => setManualValue(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          data-testid={inputTestId}
          className="min-h-[44px] flex-1 rounded-xl border border-borderc bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-orange-600 focus:outline-none"
        />
        <button
          type="submit"
          data-testid={submitTestId}
          className="min-h-[44px] rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-700"
        >
          Load
        </button>
      </form>
    </div>
  );
}
