# Debian package

**Status:** approved 2026-12-29

## Why

TimeTray already runs on Linux, but releases only ship an RPM. Debian and its derivatives should get
the same support as Fedora, including updates from inside the app.

## Approaches considered

- **A `.deb` next to the RPM (chosen):** native, and the same CI job builds both.
- AppImage or Flatpak: not native Debian packages.
- Our own APT repository: needs hosting and a GPG key.

## Design

- The Ubuntu 22.04 job builds `rpm,deb`. Targets: Debian 12+ and Ubuntu 22.04+, x86_64.
- The release and `latest.json` include the signed `.deb` as `linux-x86_64-deb`. The RPM is unchanged.
- `AppUpdater` asks Tauri for the bundle type. RPM keeps `rpm_update.rs`; the updater plugin installs
  the `.deb` with `pkexec dpkg -i`.
- The `.deb` does not recommend the GNOME AppIndicator extension, unlike the RPM: apt installs
  recommended packages by default and would bring GNOME Shell to other desktops. The README covers it.

## Limits

`dpkg -i` does not fetch new dependencies. A release that adds a system library needs a manual
`sudo apt install ./TimeTray_*_amd64.deb`.
