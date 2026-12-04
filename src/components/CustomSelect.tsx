import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface CustomSelectProps<T extends string = string> {
  ariaLabel: string;
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (nextValue: T) => void;
  variant?: "settings" | "compact" | "fill";
  disabled?: boolean;
}

export function CustomSelect<T extends string = string>({
  ariaLabel,
  value,
  options,
  onChange,
  variant = "settings",
  disabled = false,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [upward, setUpward] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const selectedOption = options[selectedIndex] ?? options[0];

  const openMenu = () => {
    if (disabled || options.length === 0) return;
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setUpward(spaceBelow < 220 && rect.top > 180);
    }
    setHighlightedIdx(selectedIndex);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      ".custom-select-option.highlighted"
    );
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlightedIdx]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === "Tab") {
        setOpen(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) =>
          options.length ? (prev + 1) % options.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) =>
          options.length ? (prev - 1 + options.length) % options.length : 0
        );
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        const opt = options[highlightedIdx];
        if (opt) {
          onChange(opt.value);
        }
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, highlightedIdx, options, onChange]);

  return (
    <div
      ref={containerRef}
      className={`custom-select variant-${variant}${open ? " open" : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        className={`custom-select-trigger variant-${variant}${open ? " open" : ""}`}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={(e) => {
          if (open || disabled) return;
          if (
            e.key === "ArrowDown" ||
            e.key === "ArrowUp" ||
            e.key === "Enter" ||
            e.key === " "
          ) {
            e.preventDefault();
            e.stopPropagation();
            openMenu();
          }
        }}
      >
        <span className="custom-select-value">
          {selectedOption ? selectedOption.label : ""}
        </span>
        <ChevronDown
          size={13}
          className={`custom-select-chevron${open ? " open" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label={`${ariaLabel} options`}
          className={`custom-select-menu${upward ? " upward" : ""}`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIdx;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`custom-select-option${isSelected ? " selected" : ""}${isHighlighted ? " highlighted" : ""}`}
                onMouseEnter={() => setHighlightedIdx(idx)}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <span className="custom-select-option-label">{opt.label}</span>
                {isSelected && (
                  <Check
                    size={13}
                    className="custom-select-check"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
