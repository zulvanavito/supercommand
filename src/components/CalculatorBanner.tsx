import type { CalcResult } from "../types";

interface CalculatorBannerProps {
  calc: CalcResult;
  selected: boolean;
  onSelect: () => void;
  onCopy: () => void;
}

export function CalculatorBanner({
  calc,
  selected,
  onSelect,
  onCopy,
}: CalculatorBannerProps) {
  const isColor = calc.kindLabel === "Color";
  const swatchColor = isColor
    ? calc.result.startsWith("#")
      ? calc.result
      : calc.input
    : null;

  return (
    <>
      <div className="section-label" data-testid="calculator-kind-label">
        {calc.kindLabel || "Calculator"}
      </div>
      <div
        role="option"
        aria-selected={selected}
        data-testid="calculator-banner"
        className={`calc-banner ${selected ? "selected" : ""}`}
        onMouseMove={() => {
          if (!selected) onSelect();
        }}
        onClick={onCopy}
      >
        <div className="calc-col">
          <span className="calc-main-val">{calc.input}</span>
          <span className="calc-pill">Expression</span>
        </div>

        <div className="calc-divider" />

        <div className="calc-col">
          <span className="calc-main-val">
            {swatchColor && (
              <span
                className="color-swatch"
                style={{ backgroundColor: swatchColor }}
              />
            )}
            {calc.result}
          </span>
          <span className="calc-pill">
            {calc.secondary ? `Result · ${calc.secondary}` : "Result"}
          </span>
        </div>
      </div>
    </>
  );
}
