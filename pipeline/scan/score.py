"""Compares the AI's outline with the expert's: overlap, and whether each expert-marked tumour was found."""
import sys,nibabel as nib,numpy as np
from scipy import ndimage as nd
from nibabel.orientations import aff2axcodes
def go(name,pred,lab,cls):
    P=nib.load(pred); L=nib.load(lab); p=np.asarray(P.dataobj)>0; l=np.asarray(L.dataobj)==cls
    if p.shape!=l.shape or not np.allclose(P.affine,L.affine,atol=1e-2): print(name,'geometry differs',p.shape,l.shape); return
    ml=abs(np.linalg.det(L.affine[:3,:3]))/1000; dice=2*(p&l).sum()/max(1,p.sum()+l.sum())
    li,ln=nd.label(l); pi,pn=nd.label(p); sz=np.bincount(li.ravel())[1:]*ml; hit=[(p&(li==i+1)).any() for i in range(ln)]
    psz=np.bincount(pi.ravel())[1:]*ml; false=[round(float(psz[i]),2) for i in range(pn) if not (l&(pi==i+1)).any()]
    print(f'{name}: overlap {dice:.2f} | expert {l.sum()*ml:.1f} ml in {ln}, AI {p.sum()*ml:.1f} ml in {pn} | found {sum(hit)}/{ln} (missed ml {[round(float(s),2) for s,h in zip(sz,hit) if not h]}) | extra regions ml {sorted(false)[::-1][:6]}')
go(sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]))
