"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, PenLine, Stamp, Type, X } from "lucide-react";

export interface SignatureValue {
  signatureImage: string;
  method: "drawn" | "typed";
  stampImage?: string;
}

interface SignaturePadProps {
  signerName: string;
  onChange: (value: SignatureValue | null) => void;
  allowStamp?: boolean;
}

const WIDTH = 640;
const HEIGHT = 200;

export default function SignaturePad({ signerName, onChange, allowStamp = true }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<"drawn" | "typed">("drawn");
  const [hasInk, setHasInk] = useState(false);
  const [typedName, setTypedName] = useState(signerName);
  const [stamp, setStamp] = useState<string | undefined>();
  const [stampError, setStampError] = useState<string | null>(null);

  useEffect(() => {
    setTypedName((prev) => prev || signerName);
  }, [signerName]);

  const clearCanvas = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    setHasInk(false);
  }, []);

  const renderTyped = useCallback((name: string) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    if (!name.trim()) {
      setHasInk(false);
      return;
    }
    let size = 64;
    ctx.fillStyle = "#0b2a5b";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    do {
      ctx.font = `italic ${size}px "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive`;
      size -= 2;
    } while (ctx.measureText(name).width > WIDTH - 40 && size > 20);
    ctx.fillText(name, WIDTH / 2, HEIGHT / 2 + 4);
    setHasInk(true);
  }, []);

  useEffect(() => {
    if (mode === "typed") renderTyped(typedName);
  }, [mode, typedName, renderTyped]);

  useEffect(() => {
    if (!hasInk || !canvasRef.current) {
      onChange(null);
      return;
    }
    onChange({ signatureImage: canvasRef.current.toDataURL("image/png"), method: mode, stampImage: stamp });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasInk, stamp, mode, typedName]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * HEIGHT,
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== "drawn") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || mode !== "drawn") return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !last.current) return;
    const p = point(e);
    ctx.strokeStyle = "#0b2a5b";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const onUp = () => {
    if (drawing.current) {
      drawing.current = false;
      last.current = null;
      setHasInk(true);
      if (canvasRef.current) {
        onChange({ signatureImage: canvasRef.current.toDataURL("image/png"), method: "drawn", stampImage: stamp });
      }
    }
  };

  const onStampFile = (file?: File | null) => {
    setStampError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStampError("Please upload a PNG or JPG image.");
      return;
    }
    if (file.size > 300_000) {
      setStampError("Stamp image must be under 300 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setStamp(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode("drawn");
              clearCanvas();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === "drawn" ? "bg-[#0F4C81] text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PenLine className="w-3.5 h-3.5" /> Draw
          </button>
          <button
            type="button"
            onClick={() => setMode("typed")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === "typed" ? "bg-[#0F4C81] text-white shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Type className="w-3.5 h-3.5" /> Type
          </button>
        </div>
        {mode === "drawn" && (
          <button
            type="button"
            onClick={clearCanvas}
            className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-red-600"
          >
            <Eraser className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      {mode === "typed" && (
        <input
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
          placeholder="Type your full name"
          className="w-full h-10 px-3 rounded-xl border bg-background text-sm"
        />
      )}

      <div className="relative rounded-2xl border-2 border-dashed border-[#0F4C81]/30 bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          width={WIDTH}
          height={HEIGHT}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
          className={`w-full h-40 touch-none ${mode === "drawn" ? "cursor-crosshair" : "cursor-default"}`}
        />
        <div className="pointer-events-none absolute left-6 right-6 bottom-8 border-b border-slate-300" />
        <span className="pointer-events-none absolute left-6 bottom-2 text-[10px] uppercase tracking-widest text-slate-400">
          {mode === "drawn" ? "Sign above the line" : "Typed electronic signature"}
        </span>
      </div>

      {allowStamp && (
        <div className="flex items-center gap-3">
          {stamp ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={stamp} alt="Company stamp" className="h-14 w-14 object-contain rounded-lg border bg-white" />
              <button
                type="button"
                onClick={() => setStamp(undefined)}
                className="absolute -top-2 -right-2 rounded-full bg-red-600 text-white p-0.5"
                title="Remove stamp"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed text-xs font-bold text-muted-foreground hover:text-foreground hover:border-[#0F4C81] cursor-pointer">
              <Stamp className="w-4 h-4" /> Upload company stamp (optional)
              <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => onStampFile(e.target.files?.[0])} />
            </label>
          )}
          {stampError && <span className="text-xs text-red-600 font-semibold">{stampError}</span>}
        </div>
      )}
    </div>
  );
}
