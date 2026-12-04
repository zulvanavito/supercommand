use std::net::UdpSocket;

#[derive(Debug, Clone, Copy)]
pub struct CpuSample {
    pub idle: u64,
    pub kernel: u64,
    pub user: u64,
}

pub(crate) fn compute_cpu_usage_pct(prev: CpuSample, curr: CpuSample) -> f32 {
    let idle_delta = curr.idle.saturating_sub(prev.idle);
    let kernel_delta = curr.kernel.saturating_sub(prev.kernel);
    let user_delta = curr.user.saturating_sub(prev.user);
    // On Windows, kernel_delta includes idle_delta.
    let total = kernel_delta.saturating_add(user_delta);
    if total == 0 {
        return 0.0;
    }
    let busy = total.saturating_sub(idle_delta);
    let pct = (busy as f64 / total as f64) * 100.0;
    ((pct * 10.0).round() / 10.0).clamp(0.0, 100.0) as f32
}

pub(crate) fn bytes_to_gb(bytes: u64) -> f64 {
    ((bytes as f64 / 1_073_741_824.0) * 10.0).round() / 10.0
}

pub(crate) fn format_battery_status(
    ac_line_status: u8,
    battery_flag: u8,
    battery_life_pct: u8,
) -> (String, Option<u8>, Option<bool>) {
    if (battery_flag & 128) != 0 || battery_life_pct == 255 {
        return ("Desktop / AC Power".to_string(), None, None);
    }
    let pct = battery_life_pct.min(100);
    let charging = ac_line_status == 1;
    let label = if charging {
        format!("{pct}% (Charging)")
    } else {
        format!("{pct}% (On Battery)")
    };
    (label, Some(pct), Some(charging))
}

fn detect_local_ipv4() -> String {
    let Ok(socket) = UdpSocket::bind("0.0.0.0:0") else {
        return "Unavailable".to_string();
    };
    if socket.connect("8.8.8.8:80").is_err() {
        return "Unavailable".to_string();
    }
    socket
        .local_addr()
        .map(|addr| addr.ip().to_string())
        .unwrap_or_else(|_| "Unavailable".to_string())
}

#[cfg(windows)]
mod imp {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    use windows::Win32::System::SystemInformation::{
        GlobalMemoryStatusEx, MEMORYSTATUSEX,
    };
    use windows::Win32::System::Threading::GetSystemTimes;

    use super::{
        bytes_to_gb, compute_cpu_usage_pct, detect_local_ipv4, format_battery_status, CpuSample,
    };
    use crate::models::SystemInfoSnapshot;

    fn filetime_to_u64(ft: FILETIME) -> u64 {
        ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
    }

    fn read_cpu_sample() -> Option<CpuSample> {
        let mut idle = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();
        unsafe {
            GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).ok()?;
        }
        Some(CpuSample {
            idle: filetime_to_u64(idle),
            kernel: filetime_to_u64(kernel),
            user: filetime_to_u64(user),
        })
    }

    fn read_memory() -> (f64, f64, u32) {
        let mut mem = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if unsafe { GlobalMemoryStatusEx(&mut mem) }.is_err() || mem.ullTotalPhys == 0 {
            return (0.0, 0.0, 0);
        }
        let used = mem.ullTotalPhys.saturating_sub(mem.ullAvailPhys);
        let pct = ((used as f64 / mem.ullTotalPhys as f64) * 100.0).round() as u32;
        (
            bytes_to_gb(used),
            bytes_to_gb(mem.ullTotalPhys),
            pct.min(100),
        )
    }

    fn read_disk() -> (String, f64, f64, u32) {
        let raw_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
        let drive_label = raw_drive.trim_end_matches('\\').to_string();
        let path_str = format!("{drive_label}\\");
        let path_h = HSTRING::from(path_str);
        let mut free_avail = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        let ok = unsafe {
            GetDiskFreeSpaceExW(
                &path_h,
                Some(&mut free_avail),
                Some(&mut total_bytes),
                Some(&mut total_free),
            )
        };
        if ok.is_err() || total_bytes == 0 {
            return (drive_label, 0.0, 0.0, 0);
        }
        let used = total_bytes.saturating_sub(free_avail);
        let used_pct = ((used as f64 / total_bytes as f64) * 100.0).round() as u32;
        (
            drive_label,
            bytes_to_gb(free_avail),
            bytes_to_gb(total_bytes),
            used_pct.min(100),
        )
    }

    fn read_battery() -> (String, Option<u8>, Option<bool>) {
        let mut sps = SYSTEM_POWER_STATUS::default();
        if unsafe { GetSystemPowerStatus(&mut sps) }.is_err() {
            return ("Desktop / AC Power".to_string(), None, None);
        }
        format_battery_status(sps.ACLineStatus, sps.BatteryFlag, sps.BatteryLifePercent)
    }

    pub fn collect_system_info(prev_cpu: Option<CpuSample>) -> (SystemInfoSnapshot, Option<CpuSample>) {
        let (cpu_usage_pct, next_sample) = match (prev_cpu, read_cpu_sample()) {
            (Some(p), Some(curr)) => (compute_cpu_usage_pct(p, curr), Some(curr)),
            (None, Some(first)) => {
                std::thread::sleep(std::time::Duration::from_millis(120));
                if let Some(second) = read_cpu_sample() {
                    (compute_cpu_usage_pct(first, second), Some(second))
                } else {
                    (0.0, Some(first))
                }
            }
            (p, None) => (0.0, p),
        };

        let (memory_used_gb, memory_total_gb, memory_used_pct) = read_memory();
        let (disk_drive, disk_free_gb, disk_total_gb, disk_used_pct) = read_disk();
        let (battery_label, battery_pct, is_charging) = read_battery();
        let local_ip = detect_local_ipv4();

        (
            SystemInfoSnapshot {
                cpu_usage_pct,
                memory_used_gb,
                memory_total_gb,
                memory_used_pct,
                disk_drive,
                disk_free_gb,
                disk_total_gb,
                disk_used_pct,
                battery_label,
                battery_pct,
                is_charging,
                local_ip,
            },
            next_sample,
        )
    }
}

#[cfg(not(windows))]
mod imp {
    use super::CpuSample;
    use crate::models::SystemInfoSnapshot;

    pub fn collect_system_info(prev_cpu: Option<CpuSample>) -> (SystemInfoSnapshot, Option<CpuSample>) {
        (
            SystemInfoSnapshot {
                cpu_usage_pct: 0.0,
                memory_used_gb: 0.0,
                memory_total_gb: 0.0,
                memory_used_pct: 0,
                disk_drive: "C:".to_string(),
                disk_free_gb: 0.0,
                disk_total_gb: 0.0,
                disk_used_pct: 0,
                battery_label: "Desktop / AC Power".to_string(),
                battery_pct: None,
                is_charging: None,
                local_ip: super::detect_local_ipv4(),
            },
            prev_cpu,
        )
    }
}

pub use imp::collect_system_info;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_cpu_delta_memory_disk_and_battery_labels() {
        let p = CpuSample {
            idle: 1000,
            kernel: 1200,
            user: 800,
        };
        let c = CpuSample {
            idle: 1500,
            kernel: 1900,
            user: 1100,
        };
        // kernel_delta = 700 (includes 500 idle), user_delta = 300 -> total = 1000, busy = 500 -> 50.0%
        assert_eq!(compute_cpu_usage_pct(p, c), 50.0);
        assert_eq!(compute_cpu_usage_pct(p, p), 0.0);

        assert_eq!(bytes_to_gb(16 * 1_073_741_824), 16.0);

        assert_eq!(
            format_battery_status(1, 128, 255),
            ("Desktop / AC Power".to_string(), None, None)
        );
        assert_eq!(
            format_battery_status(1, 8, 82),
            ("82% (Charging)".to_string(), Some(82), Some(true))
        );
        assert_eq!(
            format_battery_status(0, 1, 54),
            ("54% (On Battery)".to_string(), Some(54), Some(false))
        );
    }
}
