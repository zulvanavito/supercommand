import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Battery,
  BatteryCharging,
  Copy,
  Cpu,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Wifi,
} from "lucide-react";
import { api } from "../api/tauri";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { SystemInfoSnapshot } from "../types";

interface SystemInfoViewProps {
  onCopyValue: (val: string, label: string) => void;
  onBack: () => void;
}

interface MetricRow {
  id: string;
  label: string;
  value: string;
  sub: string;
  pct: number | null;
  copyValue: string;
  icon: typeof Cpu;
}

export function SystemInfoView({ onCopyValue, onBack }: SystemInfoViewProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<SystemInfoSnapshot | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setRefreshing(true);
    try {
      const snap = await api.getSystemInfo();
      setInfo(snap);
    } catch {
      // Ignore transient probe errors during polling
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const poll = () => {
      void api
        .getSystemInfo()
        .then((snap) => {
          if (active) setInfo(snap);
        })
        .catch(() => {});
    };
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const rows = useMemo<MetricRow[]>(() => {
    if (!info) return [];
    const cpuVal = `${info.cpuUsagePct.toFixed(1)}%`;
    const ramVal = `${info.memoryUsedGb.toFixed(1)} / ${info.memoryTotalGb.toFixed(1)} GB (${info.memoryUsedPct}%)`;
    const diskVal = `${info.diskFreeGb.toFixed(1)} GB free / ${info.diskTotalGb.toFixed(1)} GB (${info.diskUsedPct}% used)`;
    return [
      {
        id: "cpu",
        label: "CPU Usage",
        value: cpuVal,
        sub: "System processor utilization",
        pct: Math.min(100, Math.max(0, Math.round(info.cpuUsagePct))),
        copyValue: cpuVal,
        icon: Cpu,
      },
      {
        id: "ram",
        label: "Memory (RAM)",
        value: ramVal,
        sub: "Physical memory in use",
        pct: info.memoryUsedPct,
        copyValue: ramVal,
        icon: MemoryStick,
      },
      {
        id: "disk",
        label: `Disk (${info.diskDrive})`,
        value: diskVal,
        sub: "System drive capacity & free space",
        pct: info.diskUsedPct,
        copyValue: diskVal,
        icon: HardDrive,
      },
      {
        id: "battery",
        label: "Battery & Power",
        value: info.batteryLabel,
        sub:
          info.isCharging === true
            ? "Plugged in and charging"
            : info.isCharging === false
              ? "Running on battery power"
              : "AC mains power status",
        pct: info.batteryPct,
        copyValue: info.batteryLabel,
        icon: info.isCharging ? BatteryCharging : Battery,
      },
      {
        id: "ip",
        label: "Local IP",
        value: info.localIp,
        sub: "Active IPv4 address on local network",
        pct: null,
        copyValue: info.localIp,
        icon: Wifi,
      },
    ];
  }, [info]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [selectedIdx]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onBack();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        void loadSnapshot();
        return;
      }
      if (rows.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % rows.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) => (i - 1 + rows.length) % rows.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = rows[selectedIdx];
        if (chosen) onCopyValue(chosen.copyValue, chosen.label);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [loadSnapshot, onBack, onCopyValue, rows, selectedIdx]);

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
        <div className="focus-header-title">
          <Cpu size={15} />
          <span>System Info</span>
        </div>
        <span className="pill">Auto-refresh 2s</span>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void loadSnapshot()}
          aria-label="Refresh system info"
          disabled={refreshing}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div
        ref={listRef}
        className="sysinfo-pane"
        role="listbox"
        aria-label="System metrics"
      >
        {rows.length === 0 ? (
          <div className="empty-state">Reading system metrics...</div>
        ) : (
          rows.map((row, idx) => {
            const Icon = row.icon;
            const isSelected = idx === selectedIdx;
            return (
              <div
                key={row.id}
                role="option"
                aria-selected={isSelected}
                className={`sysinfo-row${isSelected ? " selected" : ""}`}
                onMouseMove={() => {
                  if (selectedIdx !== idx) setSelectedIdx(idx);
                }}
                onClick={() => onCopyValue(row.copyValue, row.label)}
              >
                <div className="item-icon sysinfo-icon">
                  <Icon size={15} />
                </div>
                <div className="sysinfo-main">
                  <div className="sysinfo-top">
                    <span className="sysinfo-label">{row.label}</span>
                    <strong className="sysinfo-value">{row.value}</strong>
                  </div>
                  <div className="sysinfo-sub">{row.sub}</div>
                  {row.pct !== null && (
                    <div className="sysinfo-bar-track" aria-hidden="true">
                      <div
                        className="sysinfo-bar-fill"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  )}
                </div>
                <Copy size={13} className="sysinfo-copy-icon" />
              </div>
            );
          })
        )}
      </div>

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>System Info</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            Copy <kbd>↵</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Refresh <kbd>Ctrl</kbd> <kbd>R</kbd>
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
