"""Pulls single cases out of the Medical Segmentation Decathlon tars with range requests."""
import json,sys,urllib.request,os
B='https://msd-for-monai.s3.us-west-2.amazonaws.com/'
import http.client
C=None
def rng(u,a,b):
    global C
    for k in range(6):
        try:
            C=C or http.client.HTTPSConnection('msd-for-monai.s3.us-west-2.amazonaws.com',timeout=60)
            C.request('GET','/'+u.split('/')[-1],headers={'Range':f'bytes={a}-{b}'}); r=C.getresponse(); d=r.read()
            if r.status==206: return d
            raise IOError(r.status)
        except Exception: C=None
    raise IOError('gave up')
def index(task):
    p=f'scans/{task}.json'
    if os.path.exists(p): return json.load(open(p))
    u=B+task+'.tar'; end=int(urllib.request.urlopen(urllib.request.Request(u,method='HEAD')).headers['Content-Length']); o=0; out={}
    while o<end-1024:
        h=rng(u,o,o+511)
        if h[:1]==b'\0': break
        s=h[124:136]; size=int.from_bytes(s[4:],'big') if s[0]&0x80 else int(s.strip(b'\0 ') or b'0',8)
        out[h[:100].rstrip(b'\0').decode()]=(o+512,size); o+=512+(size+511)//512*512
        if len(out)%25==0: print(task,len(out),f'{o/end:.0%}',flush=True)
    json.dump(out,open(p,'w')); return out
if __name__=='__main__':
    task,n=sys.argv[1],int(sys.argv[2]); ix=index(task); lab=[k for k in ix if '/labelsTr/' in k and k.endswith('.nii.gz') and '/._' not in k]
    print(task,len(ix),'files',len(lab),'labelled')
    lab.sort(key=lambda k:ix[k.replace('labelsTr','imagesTr')][1])
    for k in lab[3:3+n]:
        for d in('imagesTr','labelsTr'):
            q=k.replace('labelsTr',d); a,s=ix[q]; f='scans/'+d[:3]+'_'+q.split('/')[-1]
            if not os.path.exists(f): open(f,'wb').write(rng(B+task+'.tar',a,a+s-1))
            print(f,s>>20,'MB')
