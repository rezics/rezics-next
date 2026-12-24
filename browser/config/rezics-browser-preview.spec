# Keep the qualified Chromium binaries intact and their private libraries local.
%global debug_package %{nil}
%global _build_id_links none
%global _binary_payload w6.zstdio
%global __provides_exclude_from ^%{_libdir}/rezics-browser/.*$
%global __brp_strip %{nil}
%global __brp_strip_comment_note %{nil}
%global __brp_strip_lto %{nil}
%undefine __brp_add_determinism
%global source_date_epoch_from_changelog 0

Name:           rezics-browser-preview
Version:        %{browser_version}
Release:        %{browser_release}
Summary:        REZICS Browser %{product_version} development preview
License:        AGPL-3.0-only AND BSD-3-Clause
URL:            https://github.com/rezics/rezics-next/tree/dev/browser
ExclusiveArch:  x86_64 aarch64
Requires:       ca-certificates
Requires:       gtk3
Requires:       xdg-utils
Suggests:       openssh-clients
Suggests:       krdc

%description
REZICS Browser %{product_version} on Chromium %{browser_version}, with Workspace, Account, Vault and
the native agent and remote connection hosts. For local qualification only.

%install
install -d %{buildroot}%{_libdir} %{buildroot}%{_bindir}
cp -a %{_sourcedir}/rezics-browser %{buildroot}%{_libdir}/
ln -s ../%{_lib}/rezics-browser/chrome %{buildroot}%{_bindir}/rezics-browser
install -Dm644 %{_sourcedir}/org.rezics.browser.desktop %{buildroot}%{_datadir}/applications/org.rezics.browser.desktop
install -Dm644 %{_sourcedir}/mark.svg %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/org.rezics.browser.svg
install -Dm644 %{_sourcedir}/build.json %{buildroot}%{_defaultdocdir}/%{name}/build.json
install -d %{buildroot}%{_defaultlicensedir}/%{name}
for notice in LICENSE CHROMIUM-LICENSE CHROMIUM-CREDITS.html; do
    install -m644 %{_sourcedir}/$notice %{buildroot}%{_defaultlicensedir}/%{name}/
done

%files
%{_bindir}/rezics-browser
%{_libdir}/rezics-browser
%{_datadir}/applications/org.rezics.browser.desktop
%{_datadir}/icons/hicolor/scalable/apps/org.rezics.browser.svg
%{_defaultdocdir}/%{name}
%license %{_defaultlicensedir}/%{name}
