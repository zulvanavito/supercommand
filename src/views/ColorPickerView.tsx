import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Copy, Pipette } from "lucide-react";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { PickedColor } from "../types";

interface ColorPickerViewProps {
  color: PickedColor | null;
  history: PickedColor[];
  defaultFormat?: string;
  onSelectColor: (c: PickedColor) => void;
  onCopyValue: (val: string) => void;
  onPickAgain: () => void;
  onBack: () => void;
}

export function getColorValueForFormat(
  color: PickedColor,
  format?: string
): string {
  switch (format) {
    case "hex_lower":
      return color.hexLower;
    case "rgb":
      return color.rgb;
    case "hsl":
      return color.hsl;
    default:
      return color.hex;
  }
}

function isLightColor(r: number, g: number, b: number): boolean {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

export function ColorPickerView({
  color,
  history,
  defaultFormat,
  onSelectColor,
  onCopyValue,
  onPickAgain,
  onBack,
}: ColorPickerViewProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const formats = useMemo(() => {
    if (!color) return [];
    return [
      { label: "HEX", value: color.hex },
      { label: "HEX (lower)", value: color.hexLower },
      { label: "RGB", value: color.rgb },
      { label: "HSL", value: color.hsl },
    ];
  }, [color]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [color?.hex]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onBack();
        return;
      }
      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        onPickAgain();
        return;
      }
      if (formats.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % formats.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + formats.length) % formats.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = formats[selectedIndex];
        if (chosen) onCopyValue(chosen.value);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [formats, selectedIndex, onCopyValue, onPickAgain, onBack]);

  const swatchTextColor = color && isLightColor(color.r, color.g, color.b) ? "#111113" : "#fafafa";

  return (
    <>
      <div className="search-bar">
        <button
          type="button"
          className="icon-btn"
          onClick={onBack}
          aria-label="Back to launcher"
        >
          <ArrowLeft size={14} />
        </button>
        <div className="search-input" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Pipette size={14} />
          <span>Color Picker</span>
        </div>
        <button type="button" className="icon-btn primary" onClick={onPickAgain}>
          <Pipette size={13} /> Pick Again
        </button>
      </div>

      <div className="color-picker-pane">
        {!color ? (
          <div className="empty-state">
            No color picked yet. Click Pick Again to sample a color from your screen.
          </div>
        ) : (
          <>
            <div className="color-picker-grid">
              <div
                className="color-swatch-hero"
                style={{ backgroundColor: color.hex, color: swatchTextColor }}
                data-testid="picked-color-swatch"
              >
                <div className="color-swatch-badge">
                  <Check size={12} /> Copied{" "}
                  {getColorValueForFormat(color, defaultFormat)} to clipboard
                </div>
                <div className="color-swatch-meta">
                  <strong>{color.hex}</strong>
                  <span>
                    x: {color.x}, y: {color.y}
                  </span>
                </div>
              </div>

              <div className="color-format-list">
                {formats.map((fmt, idx) => (
                  <button
                    key={fmt.label}
                    type="button"
                    className={`color-format-row${idx === selectedIndex ? " selected" : ""}`}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => onCopyValue(fmt.value)}
                  >
                    <span className="color-format-label">{fmt.label}</span>
                    <span className="color-format-val">{fmt.value}</span>
                    <Copy size={13} className="color-format-copy" />
                  </button>
                ))}
              </div>
            </div>

            {history.length > 0 && (
              <div className="color-history-bar">
                <span className="color-format-label">Recent</span>
                <div className="color-history-swatches">
                  {history.map((item) => (
                    <button
                      key={item.hex}
                      type="button"
                      className={`color-history-swatch${item.hex === color.hex ? " active" : ""}`}
                      style={{ backgroundColor: item.hex }}
                      title={`${item.hex} (${item.rgb})`}
                      aria-label={`Select color ${item.hex}`}
                      onClick={() => onSelectColor(item)}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Color Picker</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            Copy <kbd>Enter</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Pick Again <kbd>P</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Back <kbd>Esc</kbd>
          </span>
        </div>
      </div>
    </>
  );
}
