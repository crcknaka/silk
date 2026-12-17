# Make-up and skin tone, painted into the atlas by position on the head. Runs inside
# build_model.py: PAINT holds the head triangles, their UVs, positions (engine space,
# mm), normals and the weight of the lips.
S_=2048
def raster(tri,uv,attrs):
    out=np.zeros((S_,S_,attrs.shape[1]),np.float32);hit=np.zeros((S_,S_),bool)
    px=np.stack([np.mod(uv[:,0],1)*S_-.5,(1-np.mod(uv[:,1],1))*S_-.5],1)
    for t in tri:
        a,b,c=px[t];x0,y0=np.floor(np.minimum(np.minimum(a,b),c)-1).astype(int);x1,y1=np.ceil(np.maximum(np.maximum(a,b),c)+1).astype(int)
        if x1-x0>300 or y1-y0>300: continue
        x0,y0=max(x0,0),max(y0,0);x1,y1=min(x1,S_-1),min(y1,S_-1)
        gx,gy=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1))
        den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(den)<1e-9: continue
        w0=((b[1]-c[1])*(gx-c[0])+(c[0]-b[0])*(gy-c[1]))/den;w1=((c[1]-a[1])*(gx-c[0])+(a[0]-c[0])*(gy-c[1]))/den;w2=1-w0-w1
        m=(w0>-.35)&(w1>-.35)&(w2>-.35)&((w0>=0)&(w1>=0)&(w2>=0)|~hit[y0:y1+1,x0:x1+1])
        if not m.any(): continue
        v=(w0[m,None]*attrs[t[0]]+w1[m,None]*attrs[t[1]]+w2[m,None]*attrs[t[2]])
        out[gy[m],gx[m]]=v;hit[gy[m],gx[m]]=True
    return out,hit
pt=PAINT
# Occlusion over a few millimetres, traced against the head and the eyeballs: the
# line between the lips, the nostrils, the lid creases and the ears.
from mathutils.bvhtree import BVHTree
ei=list(kinds).index('eyes');et=I[ei]-sum(len(q) for q in P[:ei]);hp=pt['pos'];ep=P[ei]
tree=BVHTree.FromPolygons([tuple(v) for v in hp]+[tuple(v) for v in ep],[tuple(map(int,t)) for t in pt['tri']]+[tuple(int(a)+len(hp) for a in t) for t in et])
gold=np.pi*(3-5**.5);dirs=np.array([(np.sqrt(1-c*c)*np.cos(gold*q),np.sqrt(1-c*c)*np.sin(gold*q),c) for q in range(40) for c in [np.sqrt(1-(q+.5)/40)]])
OCC=np.zeros(len(hp))
for v_ in np.unique(pt['tri']):
    if hp[v_,2]>45 or hp[v_,1]>262: continue
    n_=Vector(pt['nrm'][v_]);R_=n_.to_track_quat('Z','Y').to_matrix();o_=Vector(hp[v_])+n_*.12;sum_=0
    for d_ in dirs:
        r_=tree.ray_cast(o_,R_@Vector(d_),16)
        if r_[0] is not None: sum_+=1-(r_[3]/16)**2
    OCC[v_]=sum_/len(dirs)
A_,hit=raster(pt['tri'],pt['uv'],np.concatenate([pt['pos'],pt['nrm'],pt['lips'][:,None],OCC[:,None]],1).astype(np.float32))
x,y,z,nx_,ny_,nz_,lw,occ=[A_[...,i] for i in range(8)]
def ss(a,b,v): t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def blob(cx,cy,rx,ry): return np.exp(-(((np.abs(x)-cx)/rx)**2+((y-cy)/ry)**2))*hit*(nz_<.35)
skin=atlas[0:S_,0:S_,:3]
lip=pt['lips']>.5;LY=pt['pos'][lip];eyeL=np.array([v for v in P[list(kinds).index('eyes')] if v[0]>0]).mean(0)
front=LY[(np.abs(LY[:,0])<3)];ly=float((front[:,1].min()+front[:,1].max())/2)
print('LIPS y',front[:,1].min(),front[:,1].max(),'width',np.abs(LY[:,0]).max(),'EYE',eyeL)
ex,ey=float(eyeL[0]),float(eyeL[1])
# Whole body: a warm tan with a little less red in the shadows.
tone=np.array(TONE,np.float32);lum=skin.mean(-1,keepdims=True)
skin[:]=np.clip((skin*.82+lum*.18*np.array([1.06,.99,.93]))*tone,0,1)
def tint(mask,colour,amount): skin[:]=skin*(1-(mask*amount)[...,None])+skin*np.array(colour,np.float32)*(mask*amount)[...,None]
tint(blob(ex+16,ey+34,21,15),(1.06,.86,.82),.30)          # blush, high on the cheeks
tint(blob(ex+30,ey+58,14,26),(.86,.80,.76),.22)           # soft contour under the cheekbone
tint(blob(0,ey+37,11,9),(1.08,.88,.84),.35)               # nose tip
tint(blob(ex,ey-13,19,7),(.80,.68,.62),.38)               # warm shade in the crease of the lid
tint(blob(ex+13,ey-2,9,8),(.70,.56,.50),.34)              # outer corner
# The inside of the mouth has its own bright red islands in the layout.
for ux,vy,uw,vh in ((0,.33,.17,.15),(.73,.83,.22,.17)):
    r_=skin[int(vy*S_):int((vy+vh)*S_),int(ux*S_):int((ux+uw)*S_)]
    r_[r_[...,0]-r_[...,1]>.34]=(.17,.06,.055)
lm=ss(.15,.75,lw)*hit
# Fine vertical creases that fan out, a lighter middle of the lower lip, a soft edge.
fan=x/(1+.012*np.abs(y-ly)*np.sign(y-ly+1e-6));crease=(np.sin(fan*3.1+1.3*np.sin(y*.35))+.7*np.sin(fan*5.3+y*.2)+.5*np.sin(fan*8.7))/2.2
rose=np.array(LIPS,np.float32);detail_=skin.mean(-1,keepdims=True)/max(1e-3,float(skin[lm>.8].mean()))
skin[:]=skin*(1-(lm*.8)[...,None])+rose*(.45+.55*np.clip(detail_,.5,1.5))*(lm*.8)[...,None]
skin[:]*=1+(lm*(.03*crease+.10*np.exp(-(x/11)**2-((y-ly-6)/4)**2)-.07*ss(12,24,np.abs(x))))[...,None]
atlas[0:S_,0:S_,3]=1-.22*ss(.4,.95,lw)*hit*(nz_<0)           # alpha carries the gloss of the lips
mouth=(np.abs(y-ly)<17)&(np.abs(x)<32)&(z<-35)
shade=np.where(mouth,.92*ss(.42,.88,occ),.62*ss(.25,.95,occ))*hit
skin[:]*=1-shade[...,None]*np.array([.86,1.,1.])
rng_=np.random.default_rng(11)                             # a few faint freckles
fr=np.zeros((S_,S_),np.float32);ys,xs=np.nonzero((blob(ex-6,ey+30,27,13)>.35)&(lm<.05))
for q in rng_.choice(len(ys),min(len(ys),150),replace=False):
    r_=rng_.uniform(.5,1.15);cy,cx=ys[q],xs[q];gy,gx=np.mgrid[cy-4:cy+5,cx-4:cx+5]
    if gy.min()<0 or gx.min()<0 or gy.max()>=S_ or gx.max()>=S_: continue
    fr[gy,gx]=np.maximum(fr[gy,gx],np.exp(-((gy-cy)**2+(gx-cx)**2)/(2*r_*r_))*rng_.uniform(.25,1))
tint(fr,(.72,.58,.48),.42)
# The colours baked into the vertices serve the Canvas renderer.
for i_,k_ in enumerate(kinds):
    if k_ in ('skin','head'):
        a_=UV[i_];c_=atlas[np.clip((a_[:,1]*H).astype(int),0,H-1),np.clip((a_[:,0]*W).astype(int),0,W-1),:3]*255
        m_=C[i_][:,3]==0;C[i_][m_,:3]=np.clip(c_[m_],0,255)
