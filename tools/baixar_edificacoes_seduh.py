# Baixa as edificações (SEDUH/IDE-DF, FeatureServer/6) que tocam a Zona Rural do PDOT.
import json, urllib.request, urllib.parse, time, sys
S = 'https://www.geoservicos.ide.df.gov.br/arcgis/rest/services/Publico/IDEDF/FeatureServer/6/query'
def post(p):
    for t in range(6):
        try:
            req = urllib.request.Request(S, data=urllib.parse.urlencode(p).encode(), headers={'User-Agent': 'Geoportal-PIBIC-UnB'})
            j = json.load(urllib.request.urlopen(req, timeout=180))
            if 'error' not in j: return j
        except Exception as e:
            print('erro', e, file=sys.stderr)
        time.sleep(3 * (t + 1))
    raise SystemExit('falhou')
zr = json.load(open('dados/web/zona_rural.json', encoding='utf-8'))['features']
rings = [r for f in zr for p in ([f['geometry']['coordinates']] if f['geometry']['type'] == 'Polygon' else f['geometry']['coordinates']) for r in p]
ids = sorted(post({'where': '1=1', 'geometry': json.dumps({'rings': rings, 'spatialReference': {'wkid': 4326}}), 'geometryType': 'esriGeometryPolygon',
                   'inSR': '4326', 'spatialRel': 'esriSpatialRelIntersects', 'returnIdsOnly': 'true', 'f': 'json'})['objectIds'])
print(len(ids))
out = []
for i in range(0, len(ids), 1000):
    j = post({'objectIds': ','.join(map(str, ids[i:i + 1000])), 'outFields': 'objectid,ed_area,ed_fonte,ed_situacao,ed_num_pav', 'outSR': '4326', 'geometryPrecision': '6', 'f': 'json'})
    for f in j['features']:
        if f.get('geometry') and f['geometry'].get('rings'):
            out.append({'type': 'Feature', 'properties': f['attributes'], 'geometry': {'type': 'Polygon', 'coordinates': f['geometry']['rings']}})
    print(i, len(out))
json.dump({'type': 'FeatureCollection', 'features': out}, open('EDIFICACOES_SEDUH_ZONA_RURAL.geojson', 'w', encoding='utf-8'))
