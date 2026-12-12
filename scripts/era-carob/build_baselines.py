"""Build small, versioned browser derivatives from the verified public originals.

Requires numpy, pandas and pyarrow. Run with --input pointing to the four-file
snapshot; --output must be a new version directory. Never modifies originals.
"""
import argparse, calendar, hashlib, json
from pathlib import Path
from datetime import date
import numpy as np
import pandas as pd
import pyarrow.parquet as pq

REVISION='131821c7db9f474a36194bb24a6392670be2ecbf'
EXPECTED={'era-carob-climate.parquet':'065c91e42f3aaf5dcd3606f674f31914f3568776076ca2664130372659f09501','era-carob-history.parquet':'fba7e39fe47bcf9c73285830cc7f4f369b9e45394be628548e9ba9e19b50d6ad'}
ALGORITHM='calendar-complete-v1'
START=date(1950,1,2);END=date(2025,12,31)

def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for chunk in iter(lambda:f.read(8*1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def key(value):return hashlib.sha256(json.dumps(value,separators=(',',':')).encode()).hexdigest()[:20]
def write(path,data):
 path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False,sort_keys=True)+'\n')
def clean(values):return sorted({str(x) for x in values if pd.notna(x)})
def reference_window(start,end,year):
 """Preserve month/day and year offset. Feb 29 is absent in non-leap years."""
 offset=end.year-start.year
 try:a=date(year,start.month,start.day);b=date(year+offset,end.month,end.day)
 except ValueError:return None,'leap-day'
 if b>date(2020,12,31):return None,'outside-reference'
 return (a,b),None

def aggregate(prefix,counts,a,b):
 lo=(a-START).days;hi=(b-START).days+1;expected=hi-lo
 if lo<0 or hi>counts.shape[0]-1 or expected<=0:return {'days':max(expected,0),'counts':[0,0,0],'values':[None,None,None]}
 n=(counts[hi]-counts[lo]).astype(int).tolist();s=prefix[hi]-prefix[lo]
 values=[round(float(s[i] if i==0 else s[i]/expected),6) if n[i]==expected else None for i in range(3)]
 return {'days':expected,'counts':n,'values':values}

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--input',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args()
 if args.output.exists() and any(args.output.iterdir()):raise SystemExit('Output must be empty; use a new version directory')
 for name,sha in EXPECTED.items():
  if digest(args.input/name)!=sha:raise SystemExit('Input SHA-256 mismatch: '+name)
 cols=['source','source_row','dataset_id','country','crop','latitude','longitude','planting_date','harvest_date','season_precip_total','season_tmin_mean','season_tmax_mean']
 df=pq.read_table(args.input/'era-carob-climate.parquet',columns=cols).to_pandas()
 linked=df[df[['season_precip_total','season_tmin_mean','season_tmax_mean']].notna().any(axis=1)].copy()
 linked['planting_date']=pd.to_datetime(linked.planting_date,errors='raise').dt.date
 linked['harvest_date']=pd.to_datetime(linked.harvest_date,errors='raise').dt.date
 sites=linked[['latitude','longitude']].drop_duplicates().sort_values(['latitude','longitude'])
 site_index=pd.MultiIndex.from_frame(sites)
 days=(END-START).days+1
 weather=np.full((len(sites),days,3),np.nan,dtype=np.float32)
 seen=np.zeros((len(sites),days),dtype=bool)
 print('Loading histories for',len(sites),'sites;',len(linked),'linked rows',flush=True)
 origin=np.datetime64(START,'D').astype('int64');loaded=0
 for number,batch in enumerate(pq.ParquetFile(args.input/'era-carob-history.parquet').iter_batches(batch_size=262144)):
  arrays={name:batch.column(name).to_numpy(zero_copy_only=False) for name in batch.schema.names}
  ids=site_index.get_indexer(pd.MultiIndex.from_arrays([arrays['latitude'],arrays['longitude']]))
  keep=ids>=0;ids=ids[keep];dates=arrays['date'][keep].astype('datetime64[D]').astype('int64')-origin
  if np.any(seen[ids,dates]):raise ValueError('Duplicate history site-day')
  seen[ids,dates]=True
  for v,name in enumerate(['rain_mm','tmin_c','tmax_c']):weather[ids,dates,v]=arrays[name][keep]
  loaded+=int(keep.sum())
  if number%100==0:print('Read batch',number,'selected rows',loaded,flush=True)
 if not seen.all():raise ValueError('Missing calendar rows at selected sites')
 study_seasons={};baseline_keys=set();baseline_count=0;validation=[]
 for site_no,(lat,lon) in enumerate(site_index):
  values=weather[site_no];finite=np.isfinite(values)
  prefix=np.vstack([np.zeros((1,3)),np.cumsum(np.where(finite,values,0),axis=0,dtype=np.float64)])
  counts=np.vstack([np.zeros((1,3),dtype=np.int32),np.cumsum(finite,axis=0,dtype=np.int32)])
  rows=linked[(linked.latitude==lat)&(linked.longitude==lon)]
  for (a,b),group in rows.groupby(['planting_date','harvest_date']):
   if b<a:raise ValueError('Harvest precedes planting')
   signature=[float(lat),float(lon),a.strftime('%m-%d'),b.strftime('%m-%d'),b.year-a.year]
   bid=key(signature)
   if bid not in baseline_keys:
    annual=[]
    for year in range(1991,2021):
     bounds,reason=reference_window(a,b,year)
     metric=aggregate(prefix,counts,*bounds) if bounds else {'days':None,'counts':[0,0,0],'values':[None,None,None]}
     annual.append([year,metric['days'],*metric['counts'],*metric['values'],reason])
    baseline={'id':bid,'signature':signature,'columns':['year','expected_days','rain_days','tmin_days','tmax_days','rain_mm','tmin_c','tmax_c','excluded_reason'],'annual':annual}
    write(args.output/'baselines'/f'{bid}.json',baseline);baseline_keys.add(bid);baseline_count+=1
    if site_no%37==0 and len(validation)<30:validation.append({'id':bid,'signature':signature,'annual':annual})
   actual=aggregate(prefix,counts,a,b)
   for (source,study),sub in group.groupby(['source','dataset_id']):
    sid=key([source,study]);entry={'id':key([source,study,float(lat),float(lon),a.isoformat(),b.isoformat()]),'baseline':bid,'latitude':float(lat),'longitude':float(lon),'planting':a.isoformat(),'harvest':b.isoformat(),'crops':clean(sub.crop),'countries':clean(sub.country),'observations':len(sub),'actual':actual}
    study_seasons.setdefault(sid,[]).append(entry)
  if site_no%300==0:print('Computed site',site_no,'baselines',baseline_count,flush=True)
 studies=[]
 for (source,study),group in df.groupby(['source','dataset_id']):
  sid=key([source,study]);seasons=study_seasons.get(sid,[])
  item={'id':sid,'source':source,'dataset_id':study,'rows':len(group),'countries':clean(group.country),'crops':clean(group.crop),'seasons':len(seasons)};studies.append(item)
  if seasons:write(args.output/'studies'/f'{sid}.json',sorted(seasons,key=lambda x:(x['planting'],x['latitude'],x['longitude'])))
 write(args.output/'index.json',{'revision':REVISION,'algorithm':ALGORITHM,'studies':studies,'baseline_count':baseline_count,'linked_rows':len(linked),'site_count':len(sites)})
 files={str(p.relative_to(args.output)):{'bytes':p.stat().st_size,'sha256':digest(p)} for p in sorted(args.output.rglob('*.json'))}
 manifest={'data_revision':REVISION,'algorithm':ALGORITHM,'created':'2026-12-12','inputs':EXPECTED,'reference_period':['1991-01-01','2020-12-31'],'rules':{'calendar':'Planting month/day and harvest month/day with original year offset; inclusive endpoints.','leap_day':'A February 29 endpoint excludes non-leap reference years. Interior February 29 days are included.','cross_year':'Exclude reference windows ending after 2020-12-31.','completeness':'Each variable requires every expected daily value. Missing values are never zero-filled in outputs.','anomalies':'Display trial-minus-reference only when trial and all 30 reference windows are complete for that variable.','trial':'Recomputed from float32 history, not the independently extracted linked seasonal columns.','rounding':'Seasonal sums and means rounded to six decimal places.'},'counts':{'studies':len(studies),'linked_studies':len(study_seasons),'linked_observations':len(linked),'sites':len(sites),'baselines':baseline_count},'files':files}
 write(args.output/'manifest.json',manifest)
 write(args.output/'validation-samples.json',validation)
 print('DONE',manifest['counts'],'bytes',sum(x['bytes'] for x in files.values()),flush=True)
if __name__=='__main__':main()
