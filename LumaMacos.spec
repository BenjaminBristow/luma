# -*- mode: python ; coding: utf-8 -*-
import os
import tomllib
from pathlib import Path
from PyInstaller.utils.hooks import collect_all

pyproject = tomllib.loads(Path("pyproject.toml").read_text(encoding="utf-8"))
version = os.environ.get("LUMA_VERSION", pyproject["project"]["version"])

datas = [
    ('src/luma/app/web', 'luma/app/web'),
    ('pyproject.toml', '.'),
]
binaries = []
hiddenimports = []

tmp_ret = collect_all('webview')
datas += tmp_ret[0]
binaries += tmp_ret[1]
hiddenimports += tmp_ret[2]

a = Analysis(
    ['src/luma/app/main.py'],
    pathex=[],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'luma.cli',
        'pytest',
        'unittest',
        'tests',
    ],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='Luma',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='Luma',
)

app = BUNDLE(
    coll,
    name='Luma.app',
    icon='src/luma/app/web/assets/icon.icns',
    bundle_identifier='com.benjaminbristow.luma',
    info_plist={
        'CFBundleShortVersionString': version,
        'CFBundleVersion': version,
    },
)