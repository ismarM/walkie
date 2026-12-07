#!/usr/bin/env python3
"""F6C — municipality -> statistical region table (build-time, one-off).

Reads Eurostat's LAU-NUTS correspondence workbook (sheet "SI") and writes data/catalogue/municipality-regions.json.
Slovenia's 12 NUTS 3 regions are the 12 statistical regions (statistične regije) that the app's onboarding uses.

  curl -L -o /tmp/EU-27-LAU-2023-NUTS-2021.xlsx https://ec.europa.eu/eurostat/documents/345175/501971/EU-27-LAU-2023-NUTS-2021.xlsx
  python3 -I scripts/catalogue/municipality_regions.py --xlsx /tmp/EU-27-LAU-2023-NUTS-2021.xlsx --out data/catalogue/municipality-regions.json

Standard library only. The workbook is not committed (14 MB); its SHA-256 is recorded in the output.
"""
import argparse, hashlib, json, sys, zipfile
import xml.etree.ElementTree as ET

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
REGIONS = {  # NUTS 3 code -> HomeRegion id used by packages/shared/src/hiker-profile.ts
    'SI031': 'pomurska', 'SI032': 'podravska', 'SI033': 'koroska', 'SI034': 'savinjska', 'SI035': 'zasavska', 'SI036': 'posavska',
    'SI037': 'jugovzhodna', 'SI038': 'primorsko-notranjska', 'SI041': 'osrednjeslovenska', 'SI042': 'gorenjska', 'SI043': 'goriska', 'SI044': 'obalno-kraska',
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--xlsx', required=True)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    digest = hashlib.sha256(open(args.xlsx, 'rb').read()).hexdigest()
    z = zipfile.ZipFile(args.xlsx)
    workbook = ET.fromstring(z.read('xl/workbook.xml'))
    names = [s.get('name') for s in workbook.find('m:sheets', NS)]
    sheet = 'xl/worksheets/sheet%d.xml' % (names.index('SI') + 1)
    strings = [''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS)]
    rows = []
    for row in ET.fromstring(z.read(sheet)).iter('{%s}row' % NS['m']):
        cells = []
        for c in row:
            v = c.find('m:v', NS)
            cells.append(strings[int(v.text)] if c.get('t') == 's' and v is not None else (v.text if v is not None else ''))
        rows.append(cells)
    header, body = rows[0], rows[1:]
    col = {name: header.index(name) for name in ('NUTS3', 'LAU CODE', 'LAU NAME NATIONAL')}
    municipalities = []
    for r in body:
        if not r or not r[col['NUTS3']]:
            continue
        nuts3 = r[col['NUTS3']]
        if nuts3 not in REGIONS:
            sys.exit(f'unknown NUTS3 code {nuts3}')
        municipalities.append({'lau': r[col['LAU CODE']], 'name': r[col['LAU NAME NATIONAL']], 'nuts3': nuts3, 'region': REGIONS[nuts3]})
    municipalities.sort(key=lambda m: (int(m['lau'])))
    out = {
        'format': 1,
        'source': {'dataset': 'Eurostat LAU–NUTS correspondence table (EU-27-LAU-2023-NUTS-2021), sheet SI', 'url': 'https://ec.europa.eu/eurostat/web/nuts/local-administrative-units',
                   'file': 'EU-27-LAU-2023-NUTS-2021.xlsx', 'sha256': digest, 'licence': {'name': 'CC BY 4.0', 'url': 'https://creativecommons.org/licenses/by/4.0/'},
                   'attribution': '© European Union – Eurostat, LAU–NUTS correspondence table'},
        'municipalities': municipalities,
    }
    with open(args.out, 'w', encoding='utf-8') as handle:
        json.dump(out, handle, ensure_ascii=False, indent=1)
        handle.write('\n')
    print(f'{len(municipalities)} municipalities', file=sys.stderr)


if __name__ == '__main__':
    main()
