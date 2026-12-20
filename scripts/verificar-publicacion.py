#!/usr/bin/env python3
"""Verifica que la publicación esté completa antes de desplegar."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SW = ROOT / 'sw.js'

RELEASE_PATTERN = re.compile(r"^const RELEASE = '([^']+)'$", re.M)
INVENTORY_PATTERN = re.compile(r'const APP_SHELL = \[(.*?)\]', re.S)
ASSET_PATTERN = re.compile(r"'\./([^']+)'")

errors = []
warnings = []

if not SW.is_file():
    print('ERROR: no se encontró sw.js')
    sys.exit(1)

source = SW.read_text(encoding='utf-8')
release_match = RELEASE_PATTERN.search(source)
if not release_match:
    errors.append('sw.js no define una constante RELEASE válida.')
    release = '(desconocida)'
else:
    release = release_match.group(1)

inventory_match = INVENTORY_PATTERN.search(source)
if not inventory_match:
    errors.append('sw.js no define la lista APP_SHELL.')
    inventory = []
else:
    inventory = ASSET_PATTERN.findall(inventory_match.group(1))

if not re.fullmatch(r'\d+\.\d+\.\d+\+\d{4}-\d{2}-\d{2}', release):
    warnings.append(
        f'RELEASE = {release!r} no usa el formato recomendado x.y.z+AAAA-MM-DD.'
    )

duplicates = sorted({asset for asset in inventory if inventory.count(asset) > 1})
if duplicates:
    errors.append('Recursos repetidos en APP_SHELL: ' + ', '.join(duplicates))

missing_files = sorted(asset for asset in set(inventory) if not (ROOT / asset).is_file())
if missing_files:
    errors.append('Recursos de APP_SHELL que no existen: ' + ', '.join(missing_files))

actual_files = {'index.html', 'manifest.webmanifest'}
actual_files.update(
    str(path.relative_to(ROOT)) for path in (ROOT / 'icons').rglob('*') if path.is_file()
)
for directory in ('src', 'styles'):
    actual_files.update(
        str(path.relative_to(ROOT))
        for path in (ROOT / directory).rglob('*')
        if path.is_file()
    )

missing_from_inventory = sorted(actual_files - set(inventory))
if missing_from_inventory:
    errors.append(
        'Archivos de la app fuera de APP_SHELL: ' + ', '.join(missing_from_inventory)
    )

print(f'Release: {release}')
print(f'Caché:   morse-code-{release}')
print(f'Recursos inventariados: {len(inventory)}')

for warning in warnings:
    print(f'AVISO: {warning}')
for error in errors:
    print(f'ERROR: {error}')

if errors:
    print('\nPublicación incompleta. Corregí los errores antes de desplegar.')
    sys.exit(1)

print('\nInventario completo y coherente. Listo para verificar en el navegador.')
