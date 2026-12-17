# Builds the Silk portrait with MPFB2 (MakeHuman for Blender) and exports it for the engine.
# Needs Blender 4.2+ with the MPFB extension and the asset packs makehuman_system_assets,
# skins01, eyebrows01 and eyelashes01 (all CC0). Usage, from the project root:
#   /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/model/build_model.py -- src/assets
# Writes girl.bin (geometry) and girl.webp (texture atlas). See src/model.ts for the format.
import importlib, sys, os, struct, json
import bpy, numpy as np
from mathutils import Vector, Matrix
def imp(pkg, key):
    for m in list(sys.modules):
        if m.endswith(pkg): return getattr(importlib.import_module(m), key)
    raise ValueError(pkg + ' not found: is the MPFB extension enabled?')
HumanService = imp('mpfb.services.humanservice', 'HumanService')
TargetService = imp('mpfb.services.targetservice', 'TargetService')
AssetService = imp('mpfb.services.assetservice', 'AssetService')
LocationService = imp('mpfb.services.locationservice', 'LocationService')
HOP = imp('mpfb.entities.objectproperties', 'HumanObjectProperties')
OUT = sys.argv[sys.argv.index('--') + 1]
def asset(sub, name):
    p = AssetService.find_asset_absolute_path(name, asset_subdir=sub)
    if p is None: raise RuntimeError('missing asset ' + sub + '/' + name)
    return p
# Young woman with a soft oval face: almond eyes, straight brows rising outward, a
# straight narrow nose, full lips with a hint of a smile and a small rounded chin.
MACROS = dict(gender=0.0, age=0.48, muscle=0.5, weight=0.45, height=0.55, proportions=1.0,
              cupsize=0.6, firmness=0.6, african=0.14, asian=0.12, caucasian=0.74)
SKIN, SUIT, EYES, BROWS, LASHES, TEETH = 'young_caucasian_female2', 'female_elegantsuit01', 'low-poly', 'eyebrow004', 'eyelashes02', 'teeth_base'
# Skin and lip colour; iris: two textures, their mix and the saturation kept.
TONE, LIPS = (.95, .86, .78), (.60, .35, .31)
# Lips slightly parted and pressed together, for small idle movements of the mouth.
PART, PURSE = 'caucasian/mouth-parling', 'caucasian/mouth-compression'
IRIS = ('eyes/materials/grey_eye.png', 'eyes/materials/lightblue_eye.png', .42, .5)
FACE={
 "head/head-oval":.5,"head/head-scale-horiz-decr":.5,"head/head-fat-decr":.1,
 "eyes/*-eye-scale-incr":.4,"eyes/*-eye-corner2-up":.5,"eyes/*-eye-bag-decr":.6,"eyes/*-eye-trans-in":.3,
 "nose/nose-scale-horiz-decr":.3,"nose/nose-point-width-decr":.45,"nose/nose-flaring-decr":.3,"nose/nose-hump-decr":.3,
 "mouth/mouth-cupidsbow-incr":.45,"mouth/mouth-scale-vert-decr":.4,"mouth/mouth-lowerlip-width-incr":.3,
 "mouth/mouth-upperlip-volume-decr":.5,"mouth/mouth-lowerlip-volume-decr":.6,"mouth/mouth-lowerlip-height-decr":.35,
 "mouth/mouth-scale-horiz-incr":.1,"mouth/mouth-angles-up":.25,
 "chin/chin-width-decr":.3,"chin/chin-bones-decr":.45,
 "cheek/*-cheek-bones-incr":.25,
 "eyebrows/eyebrows-angle-up":.9,"eyebrows/eyebrows-trans-up":.1,
 "expression/units/caucasian/mouth-corner-puller":.24,
 "ears/*-ear-wing-decr":.35,"ears/*-ear-scale-decr":.35,
 "neck/measure-neck-circ-decr":.4,"neck/measure-neck-height-incr":.2,
}
# Experiments: SILK_MODEL='{"FACE":{...},"MACROS":{...},"BROWS":"..."}' overrides the settings above.
for key_, value_ in json.loads(os.environ.get('SILK_MODEL', '{}')).items():
    if isinstance(value_, dict): globals()[key_].update(value_)
    else: globals()[key_] = value_

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    h = HumanService.create_human()
    for k, v in MACROS.items(): HOP.set_value(k, v, entity_reference=h)
    TargetService.reapply_macro_details(h)
    targets = LocationService.get_mpfb_data('targets')
    for k, v in FACE.items():
        for side in ('lr' if '*' in k else ' '):
            if v: TargetService.load_target(h, os.path.join(targets, k.replace('*', side) + '.target.gz'), weight=v)
    # Expressions that the scene animates: loaded with no weight, exported as morphs.
    global KEYS
    KEYS = {}
    for key_, name_ in (('smile', 'asian/mouth-corner-puller'), ('part', PART), ('purse', PURSE)):
        before = {b.name for b in h.data.shape_keys.key_blocks}
        TargetService.load_target(h, os.path.join(targets, 'expression/units/' + name_ + '.target.gz'), weight=0.0)
        KEYS[key_] = [b.name for b in h.data.shape_keys.key_blocks if b.name not in before][0]
    HumanService.set_character_skin(asset('skins', SKIN + '.mhmat'), h, skin_type='MAKESKIN')
    # The rig goes first so that eyes, cards and clothes are weighted to it.
    HumanService.add_builtin_rig(h, 'default')
    for sub, f, t in [('eyes', EYES, 'Eyes'), ('eyebrows', BROWS, 'Eyebrows'), ('eyelashes', LASHES, 'Eyelashes'), ('teeth', TEETH, 'Teeth'), ('clothes', SUIT, 'Clothes')]:
        HumanService.add_mhclo_asset(asset(sub, f + '.mhclo'), h, asset_type=t)
    # Keep the body under the suit: the skirt can be lifted. Skin that would show
    # through the cloth is pushed below it at export.
    for m in h.modifiers:
        if m.type == 'MASK' and m.name.startswith('Delete.'): m.show_viewport = m.show_render = False
    rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='POSE')
    # Relaxed standing pose: arms down from the A-pose, elbows slightly bent.
    def aim(name,d):
        bpy.context.view_layer.update()
        pb=rig.pose.bones[name];M=rig.matrix_world@pb.matrix
        cur=(M.to_3x3()@Vector((0,1,0))).normalized()
        q=cur.rotation_difference(Vector(d).normalized())
        new=Matrix.Translation(M.translation)@q.to_matrix().to_4x4()@M.to_3x3().to_4x4()
        pb.matrix=rig.matrix_world.inverted()@new
    for s in (1,-1):
        S='.L' if s>0 else '.R'
        aim('upperarm01'+S,(s*.17,.06,-1));aim('upperarm02'+S,(s*.17,.06,-1))
        aim('lowerarm01'+S,(s*.10,-.16,-1));aim('lowerarm02'+S,(s*.10,-.16,-1))
        aim('wrist'+S,(s*.02,-.10,-1))
    # Relaxed hands: fingers curl a little more toward the tips, the thumb rests in.
    bpy.context.view_layer.update()
    for S in ('.L','.R'):
        for f_,a_ in ((2,(.18,.30,.22)),(3,(.22,.36,.26)),(4,(.26,.40,.28)),(5,(.30,.44,.30)),(1,(.05,.12,.16))):
            for seg,ang in enumerate(a_,1):
                pb=rig.pose.bones.get('finger%d-%d%s'%(f_,seg,S))
                if pb: pb.rotation_mode='XYZ';pb.rotation_euler=(CURL*ang,0,0)
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.context.view_layer.update()
    return h
CURL=float(os.environ.get('SILK_CURL','1'))
h = build()
for o in bpy.data.objects:
    for m in getattr(o, 'modifiers', []):
        if m.type == 'SUBSURF': m.levels = m.render_levels = (1 if 'suit' in o.name else 2 if 'poly' in o.name else 0)
bpy.context.view_layer.update()
_e = h.evaluated_get(bpy.context.evaluated_depsgraph_get()); TOP = max((_e.matrix_world @ v.co).z for v in _e.to_mesh().vertices)
# Engine space: millimetres, crown at y=5, Y down, face toward -Z, cranium centred on z=0.
ZC=-0.060
W,H=2048,2560
atlas=np.zeros((H,W,4),np.float32)
def image_of(o):
    for m in o.data.materials:
        for n in m.node_tree.nodes:
            if n.type=='TEX_IMAGE' and n.image and n.name=='diffuseTexture': return n.image
    raise RuntimeError('no texture in '+o.name+' (the mindfront assets are plain geometry)')
def pixels(img,w,h):
    im=img.copy();im.scale(w,h)
    a=np.empty(w*h*4,np.float32);im.pixels.foreach_get(a)
    return a.reshape(h,w,4)[::-1]
REGION={}
def place(key,img,x,y,w,h):
    atlas[y:y+h,x:x+w]=pixels(img,w,h);REGION[key]=(x,y,w,h)
kinds={}
for o in bpy.data.objects:
    if o.type!='MESH' or o.hide_render: continue
    n=o.name
    k='skin' if n=='Human' else 'eyes' if 'poly' in n else 'brows' if 'eyebrow' in n else 'lashes' if 'eyelash' in n else 'teeth' if 'teeth' in n else 'suit' if 'suit' in n else None
    if k: kinds[k]=o
place('skin',image_of(kinds['skin']),0,0,2048,2048)
iris=[pixels(bpy.data.images.load(LocationService.get_user_data(f)),512,512) for f in IRIS[:2]]
eye_=iris[0]*(1-IRIS[2])+iris[1]*IRIS[2];grey_=eye_[...,:3].mean(-1,keepdims=True)
eye_[...,:3]=grey_+(eye_[...,:3]-grey_)*IRIS[3]
eye_[...,:3]=np.clip((eye_[...,:3]-.45)*1.22+.43,0,1)
atlas[2048:2560,0:512]=eye_;REGION['eyes']=(0,2048,512,512)
place('brows',image_of(kinds['brows']),512,2048,1024,512)
place('lashes',image_of(kinds['lashes']),1536,2048,512,512)
# Suit: black blouse, charcoal skirt, folds from the AO map.
suit=kinds['suit'];sd=pixels(image_of(suit),512,512)
ao=[n.image for m in suit.data.materials for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.name=='aomapTexture'][0]
sa=pixels(ao,512,512)[...,0]
r,g,b=sd[...,0],sd[...,1],sd[...,2]
raw=((abs(r-g)<.05)&(abs(g-b)<.05)&(g>.18)&(g<.5)).astype(np.float32)
for _ in range(2):
    pad_=np.pad(raw,8,mode='edge');raw=sum(pad_[dy:dy+512,dx:dx+512] for dy in range(0,17,4) for dx in range(0,17,4))/25
skirt=raw>.7
MAT={'skin':0,'head':0,'eyes':4,'brows':1,'lashes':1,'teeth':2,'suit':3}
P=[];N=[];UV=[];C=[];I=[];BL=[];SMD=[];BRD=[];PTD=[];PUD=[];base=0
# The head and neck are exported with one level of subdivision, the rest without.
HEAD_Y=470
kinds['head']=kinds['skin'];REGION['head']=REGION['skin']
SUB=kinds['skin'].modifiers.new('HeadDetail','SUBSURF');SUB.levels=SUB.render_levels=0
def detail(k):
    if k in ('skin','head'): SUB.levels=1 if k=='head' else 0
    bpy.context.view_layer.update()
def shape(k):
    detail(k);o=kinds[k]
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=e.to_mesh()
    M=e.matrix_world;R=M.to_3x3().inverted().transposed()
    return (np.array([M@v.co for v in me.vertices]),
            np.array([(R@me.corner_normals[i].vector).normalized() for i in range(len(me.loops))]))
OPEN={k:shape(k) for k in kinds}
rig=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
# Expressions from the face bones, moved in world millimetres: x outward, y back, z up.
def expression(moves):
    saved={}
    for name,(ox,oy,oz) in moves.items():
        for S in ('.L','.R'):
            pb=rig.pose.bones.get(name+S)
            if not pb: continue
            saved[pb.name]=pb.location.copy()
            bpy.context.view_layer.update()
            M=rig.matrix_world@pb.matrix;side=1 if (rig.matrix_world@pb.head).x>0 else -1
            M.translation+=Vector((side*ox,oy,oz))/1000
            pb.matrix=rig.matrix_world.inverted()@M
    bpy.context.view_layer.update()
    out={k:shape(k)[0] for k in kinds}
    for name,m in saved.items(): rig.pose.bones[name].location=m
    bpy.context.view_layer.update()
    return out
def morph(name,amount):
    key=kinds['skin'].data.shape_keys.key_blocks[KEYS[name]];key.value=amount
    out={k:shape(k)[0] for k in kinds};key.value=0
    return out
SMILE=morph('smile',.36);PARTED=morph('part',1);PURSED=morph('purse',1)
BROW=expression({'oculi01':(.4,0,4.2),'oculi02':(0,0,2.6),'temporalis01':(0,0,.8)})
# Blink: close the lids with the eyelid bones and keep the difference as a morph.
for S in ('.L','.R'):
    for name,angle in (('orbicularis03'+S,-.64),('orbicularis04'+S,.14)):
        pb=rig.pose.bones[name];pb.rotation_mode='XYZ';pb.rotation_euler=(angle,0,0)
bpy.context.view_layer.update()
PAINT={}
for k,o in kinds.items():
    detail(k);e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=e.to_mesh();me.calc_loop_triangles()
    uvl=me.uv_layers.active.data
    closed=np.array([e.matrix_world@v.co for v in me.vertices])
    co,cn=OPEN[k]
    uv=np.array([uvl[i].uv for i in range(len(me.loops))])
    vidx=np.array([l.vertex_index for l in me.loops])
    keymap={};tri=[]
    for t in me.loop_triangles:
        ids=[]
        for li in t.loops:
            key=(vidx[li],round(uv[li,0],5),round(uv[li,1],5))
            j=keymap.get(key)
            if j is None: j=keymap[key]=len(keymap)
            ids.append(j)
        tri.append(ids)
    n=len(keymap)
    first={}
    for li in range(len(me.loops)):
        key=(vidx[li],round(uv[li,0],5),round(uv[li,1],5));j=keymap.get(key)
        if j is not None and j not in first: first[j]=li
    order=np.array([first[j] for j in range(n)])
    p=co[vidx[order]];nr=cn[order];u=uv[order]
    # Smooth normals per vertex position across seams.
    acc={}
    for j in range(n): acc.setdefault(vidx[order][j],[]).append(j)
    for js in acc.values():
        if len(js)>1:
            m_=nr[js].sum(0);m_/=np.linalg.norm(m_)+1e-9;nr[js]=m_
    q=closed[vidx[order]]-p;BL.append(np.stack([-q[:,0],-q[:,2],q[:,1]],1)*1000)
    for D_,E_ in ((SMD,SMILE),(BRD,BROW),(PTD,PARTED),(PUD,PURSED)):
        q=E_[k][vidx[order]]-p;D_.append(np.stack([-q[:,0],-q[:,2],q[:,1]],1)*1000)
    if k in ('skin','head'):
        # Skin stays at least 4 mm under the suit, including the collar and the hips.
        from mathutils import kdtree
        sp=OPEN['suit'][0];kd=kdtree.KDTree(len(sp))
        for i_,v_ in enumerate(sp): kd.insert(v_,i_)
        kd.balance();shift=np.zeros(n)
        for j in range(n):
            best=None
            for c_,i_,d_ in kd.find_range(p[j],.02):
                s_=np.array(c_)-p[j];t_=s_@nr[j];lat=np.linalg.norm(s_-t_*nr[j])
                if lat<.012 and t_>-.012 and (best is None or t_<best): best=t_
            if best is not None and best<.004: shift[j]=min(.03,.004-best)
        p=p-nr*shift[:,None]
        print('INSET',int((shift>0).sum()),'vertices, max mm',shift.max()*1000)
        # Weights of the hips and upper thighs, for the shorts under the skirt.
        names={g.index:g.name for g in o.vertex_groups}
        arms=np.zeros(len(me.vertices))
        for v_ in me.vertices:
            arms[v_.index]=sum(g.weight for g in v_.groups if names.get(g.group,'').startswith(('upperarm','lowerarm','wrist','finger','metacarpal')))
        arms=arms[vidx[order]]
        def group(*g_):
            w_=np.zeros(len(me.vertices))
            for v_ in me.vertices: w_[v_.index]=sum(g.weight for g in v_.groups if names.get(g.group,'') in g_)
            return w_[vidx[order]]
        covered=group('Delete.'+SUIT)>.5
    X=-p[:,0]*1000;Y=(TOP-p[:,2])*1000+5;Z=(p[:,1]-ZC)*1000
    NX=-nr[:,0];NY=-nr[:,2];NZ=nr[:,1]
    if k=='suit':
        px=np.clip((u[:,0]*511).astype(int),0,511);py=np.clip(((1-u[:,1])*511).astype(int),0,511)
        # Grey trims of the blouse share their tone with the skirt: tell them apart by height.
        low=skirt[py,px]&(Y>560);shade_=.55+.45*sa[py,px][:,None]
        col=np.where(low[:,None],np.array([.20,.19,.205]),np.array([.045,.045,.052]))*shade_;uu=np.mod(u,1)
        # Fabric scale: millimetres per unit of the suit UV layout.
        tt=np.array(tri);e1=p[tt[:,1]]-p[tt[:,0]];e2=p[tt[:,2]]-p[tt[:,0]]
        f1=u[tt[:,1]]-u[tt[:,0]];f2=u[tt[:,2]]-u[tt[:,0]]
        A3=np.linalg.norm(np.cross(e1,e2),axis=1).sum();A2=np.abs(f1[:,0]*f2[:,1]-f1[:,1]*f2[:,0]).sum()
        print('SUIT MM PER UV',np.sqrt(A3/A2)*1000)
        mat=np.where(low,5,3)[:,None]
    elif k=='teeth':
        # Enamel from the asset texture, darker toward the back of the mouth: the
        # teeth are lit by vertex colour and never sample the atlas.
        tex=pixels(image_of(o),256,256)
        px=np.clip((np.mod(u[:,0],1)*255).astype(int),0,255);py=np.clip(((1-np.mod(u[:,1],1))*255).astype(int),0,255)
        lum=tex[py,px,:3].mean(1);lum=lum/max(np.percentile(lum,90),1e-3)
        gum=(tex[py,px,0]-tex[py,px,2])>.12
        col=np.where(gum[:,None],np.array([.55,.27,.26]),np.array([.85,.77,.66]))*np.clip(lum,.55,1)[:,None]
        # The lips and cheeks shade the teeth: darker toward the back and the corners,
        # and the lower row sits in the shadow of the upper one.
        front=np.percentile(Z[~gum],2);deep=np.maximum(0,Z-front)
        col*=((1-.75*np.clip((deep-2)/12,0,1)**.8)*(1-.3*np.clip((Y-190)/8,0,1)))[:,None]
        uu=np.zeros((n,2))
        print('TEETH depth mm',deep.max(),'colour',col.mean(0))
    else:
        x0,y0,w,hh=REGION[k]
        ax=(x0+np.mod(u[:,0],1)*w)/W;ay=(y0+(1-np.mod(u[:,1],1))*hh)/H
        uu=np.stack([ax,ay],1)
        col=atlas[np.clip((ay*H).astype(int),0,H-1),np.clip((ax*W).astype(int),0,W-1),:3]
    tri=np.array(tri)
    keep=~np.all(Y[tri]>1260,axis=1)
    if k=='skin': # Skin no one can see: the trunk under the blouse and the arms in the sleeves.
        keep&=~np.any(Y[tri]<HEAD_Y-12,axis=1)&~np.all((covered&((Y<600)|(arms>.05)))[tri],axis=1)
    if k=='teeth': keep&=~np.all((Z-Z.min())[tri]>28,axis=1) # molars stay out of sight
    if k=='head':
        keep&=np.any(Y[tri]<HEAD_Y,axis=1)&~np.all((covered&(Y>330))[tri],axis=1)
        PAINT=dict(tri=tri[keep],uv=u,pos=np.stack([X,Y,Z],1),nrm=np.stack([NX,NY,NZ],1),lips=group('lips'))
    P.append(np.stack([X,Y,Z],1));N.append(np.stack([NX,NY,NZ],1));UV.append(uu)
    if k!='suit': mat=np.full((n,1),MAT[k])
    if k=='skin':
        mid=(np.abs(X)<6)&(Y>600)&(Y<1100);crotch=Y[mid].max()
        # Short briefs: the leg opening rises from the inner thigh to the hip.
        shorts=(Y>640)&(Y<crotch+16-.62*np.maximum(0,np.abs(X)-35))&(arms<.05)
        print('CROTCH',crotch)
        col[shorts]=[.16,.155,.17];mat[shorts]=7
        print('SHORTS',int(shorts.sum()))
    C.append(np.concatenate([np.clip(col*255,0,255),mat],1));I.append(tri[keep]+base);base+=n
    print("PART",k,n,len(tri[keep]),"Y",Y.min(),Y.max(),"X",X.min(),X.max(),"Z",Z.min(),Z.max())
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'paint.py')).read())
P=np.concatenate(P);N=np.concatenate(N);UV=np.concatenate(UV);C=np.concatenate(C);BL=np.concatenate(BL);SMD=np.concatenate(SMD);BRD=np.concatenate(BRD);PTD=np.concatenate(PTD);PUD=np.concatenate(PUD);I=np.concatenate(I).astype(np.uint32)
# Drop vertices no triangle uses.
used=np.zeros(len(P),bool);used[I.ravel()]=True;remap=np.cumsum(used)-1
P,N,UV,C,BL,SMD,BRD,PTD,PUD=[a[used] for a in (P,N,UV,C,BL,SMD,BRD,PTD,PUD)];I=remap[I].astype(np.uint32)
pad=lambda b:b+b'\0'*((-len(b))%4)
blob=b'SILK'+struct.pack('<III',4,len(P),I.size)
blob+=pad(np.round(P*16).astype('<i2').tobytes())+pad(np.round(N*127).astype('i1').tobytes())
blob+=pad(np.round(UV*65535).astype('<u2').tobytes())+pad(np.round(C).astype('u1').tobytes())+I.astype('<u4').tobytes()
# Sparse blink morph: count, vertex indices, offsets in 1/16 mm.
moving=np.nonzero(np.abs(BL).max(1)>.05)[0]
blob+=struct.pack('<I',len(moving))+moving.astype('<u4').tobytes()+pad(np.round(BL[moving]*16).astype('<i2').tobytes())
print('BLINK',len(moving),'max mm',np.abs(BL).max())
# Version 3: smile and raised brows, version 4: parted and pressed lips. Same sparse layout.
for name,D_ in (('SMILE',SMD),('BROW',BRD),('PART',PTD),('PURSE',PUD)):
    moving=np.nonzero(np.abs(D_).max(1)>.05)[0]
    blob+=struct.pack('<I',len(moving))+moving.astype('<u4').tobytes()+pad(np.round(D_[moving]*16).astype('<i2').tobytes())
    print(name,len(moving),'max mm',np.abs(D_).max())
open(OUT+'/girl.bin','wb').write(blob)
img=bpy.data.images.new('atlas',W,H,alpha=True);img.pixels.foreach_set(atlas[::-1].ravel())
img.filepath_raw=OUT+'/girl.webp';img.file_format='WEBP'
try: img.save(quality=86)
except TypeError: img.save()
print("DONE verts",len(P),"tris",I.size//3,"bytes",len(blob))
