# Builds the Silk portrait with MPFB2 (MakeHuman for Blender) and exports it for the engine.
# Needs Blender 4.2+ with the MPFB extension and the asset packs makehuman_system_assets,
# skins01, eyebrows01 and eyelashes01 (all CC0). Usage, from the project root:
#   /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/model/build_model.py -- src/assets
# Writes girl.bin (geometry) and girl.webp (texture atlas). See src/model.ts for the format.
import importlib, sys, os, struct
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
# Young woman, idealised proportions; face targets for an oval face, larger eyes,
# a narrower nose, fuller lips, higher cheekbones and a softer jaw.
MACROS = dict(gender=0.0, age=0.5, muscle=0.5, weight=0.45, height=0.55, proportions=1.0,
              cupsize=0.6, firmness=0.6, african=0.0, asian=0.0, caucasian=1.0)
SKIN, SUIT, EYES, BROWS, LASHES = 'darthfurby_caucasian_female', 'female_elegantsuit01', 'low-poly', 'eyebrow008', 'eyelashes02'
IRIS = 'eyes/materials/green_eye.png'
FACE={
 "head/head-oval":1.0,"head/head-invertedtriangular":.35,"head/head-scale-horiz-decr":.2,
 "eyes/l-eye-scale-incr":.55,"eyes/r-eye-scale-incr":.55,"eyes/l-eye-corner2-up":.4,"eyes/r-eye-corner2-up":.4,
 "eyes/l-eye-height2-incr":.35,"eyes/r-eye-height2-incr":.35,"eyes/l-eye-bag-decr":.5,"eyes/r-eye-bag-decr":.5,
 "nose/nose-scale-horiz-decr":.5,"nose/nose-point-width-decr":.6,"nose/nose-volume-decr":.4,"nose/nose-point-up":.35,"nose/nose-flaring-decr":.5,"nose/nose-width1-decr":.4,
 "mouth/mouth-upperlip-volume-incr":.6,"mouth/mouth-lowerlip-volume-incr":.7,"mouth/mouth-cupidsbow-incr":.6,"mouth/mouth-angles-up":.3,"mouth/mouth-scale-horiz-decr":.1,
 "chin/chin-width-decr":.6,"chin/chin-triangle":.4,"chin/chin-bones-decr":.4,"chin/chin-prominent-incr":.15,
 "cheek/l-cheek-bones-incr":.5,"cheek/r-cheek-bones-incr":.5,"cheek/l-cheek-volume-decr":.35,"cheek/r-cheek-volume-decr":.35,
 "eyebrows/eyebrows-angle-up":.3,
 "neck/measure-neck-circ-decr":.4,"neck/measure-neck-height-incr":.2,
}

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    h = HumanService.create_human()
    for k, v in MACROS.items(): HOP.set_value(k, v, entity_reference=h)
    TargetService.reapply_macro_details(h)
    targets = LocationService.get_mpfb_data('targets')
    for k, v in FACE.items(): TargetService.load_target(h, os.path.join(targets, k + '.target.gz'), weight=v)
    HumanService.set_character_skin(asset('skins', SKIN + '.mhmat'), h, skin_type='MAKESKIN')
    # The rig goes first so that eyes, cards and clothes are weighted to it.
    HumanService.add_builtin_rig(h, 'default')
    for sub, f, t in [('eyes', EYES, 'Eyes'), ('eyebrows', BROWS, 'Eyebrows'), ('eyelashes', LASHES, 'Eyelashes'), ('clothes', SUIT, 'Clothes')]:
        HumanService.add_mhclo_asset(asset(sub, f + '.mhclo'), h, asset_type=t)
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
    for s in (1, -1):
        S = '.L' if s > 0 else '.R'
        aim('upperarm01' + S, (s * .17, .06, -1)); aim('upperarm02' + S, (s * .17, .06, -1))
        aim('lowerarm01' + S, (s * .10, -.16, -1)); aim('lowerarm02' + S, (s * .10, -.16, -1))
        aim('wrist' + S, (s * .02, -.10, -1))
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.context.view_layer.update()
    return h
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
    k='skin' if n=='Human' else 'eyes' if 'poly' in n else 'brows' if 'eyebrow' in n else 'lashes' if 'eyelash' in n else 'suit' if 'suit' in n else None
    if k: kinds[k]=o
place('skin',image_of(kinds['skin']),0,0,2048,2048)
place('eyes',bpy.data.images.load(LocationService.get_user_data(IRIS)),0,2048,512,512)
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
suitcol=np.where(skirt[...,None],np.array([.20,.19,.205]),np.array([.045,.045,.052]))*(.55+.45*sa[...,None])
MAT={'skin':0,'eyes':4,'brows':1,'lashes':1,'suit':3}
P=[];N=[];UV=[];C=[];I=[];BL=[];base=0
def shape(o):
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=e.to_mesh()
    M=e.matrix_world;R=M.to_3x3().inverted().transposed()
    return (np.array([M@v.co for v in me.vertices]),
            np.array([(R@me.corner_normals[i].vector).normalized() for i in range(len(me.loops))]))
OPEN={k:shape(o) for k,o in kinds.items()}
# Blink: close the lids with the eyelid bones and keep the difference as a morph.
rig=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
for S in ('.L','.R'):
    for name,angle in (('orbicularis03'+S,-.55),('orbicularis04'+S,.14)):
        pb=rig.pose.bones[name];pb.rotation_mode='XYZ';pb.rotation_euler=(angle,0,0)
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
for k,o in kinds.items():
    e=o.evaluated_get(dg);me=e.to_mesh();me.calc_loop_triangles()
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
    X=-p[:,0]*1000;Y=(TOP-p[:,2])*1000+5;Z=(p[:,1]-ZC)*1000
    q=closed[vidx[order]]-p;BL.append(np.stack([-q[:,0],-q[:,2],q[:,1]],1)*1000)
    NX=-nr[:,0];NY=-nr[:,2];NZ=nr[:,1]
    if k=='suit':
        px=np.clip((u[:,0]*511).astype(int),0,511);py=np.clip(((1-u[:,1])*511).astype(int),0,511)
        col=suitcol[py,px];uu=np.zeros((n,2))
        mat=np.where(skirt[py,px],5,3)[:,None]
    else:
        x0,y0,w,hh=REGION[k]
        ax=(x0+np.mod(u[:,0],1)*w)/W;ay=(y0+(1-np.mod(u[:,1],1))*hh)/H
        uu=np.stack([ax,ay],1)
        col=atlas[np.clip((ay*H).astype(int),0,H-1),np.clip((ax*W).astype(int),0,W-1),:3]
    tri=np.array(tri)
    keep=~np.all(Y[tri]>1260,axis=1)
    P.append(np.stack([X,Y,Z],1));N.append(np.stack([NX,NY,NZ],1));UV.append(uu)
    if k!='suit': mat=np.full((n,1),MAT[k])
    C.append(np.concatenate([np.clip(col*255,0,255),mat],1));I.append(tri[keep]+base);base+=n
    print("PART",k,n,len(tri[keep]),"Y",Y.min(),Y.max(),"X",X.min(),X.max(),"Z",Z.min(),Z.max())
P=np.concatenate(P);N=np.concatenate(N);UV=np.concatenate(UV);C=np.concatenate(C);BL=np.concatenate(BL);I=np.concatenate(I).astype(np.uint32)
# Drop vertices no triangle uses.
used=np.zeros(len(P),bool);used[I.ravel()]=True;remap=np.cumsum(used)-1
P,N,UV,C,BL=P[used],N[used],UV[used],C[used],BL[used];I=remap[I].astype(np.uint32)
pad=lambda b:b+b'\0'*((-len(b))%4)
blob=b'SILK'+struct.pack('<III',2,len(P),I.size)
blob+=pad(np.round(P*16).astype('<i2').tobytes())+pad(np.round(N*127).astype('i1').tobytes())
blob+=pad(np.round(UV*65535).astype('<u2').tobytes())+pad(np.round(C).astype('u1').tobytes())+I.astype('<u4').tobytes()
# Sparse blink morph: count, vertex indices, offsets in 1/16 mm.
moving=np.nonzero(np.abs(BL).max(1)>.05)[0]
blob+=struct.pack('<I',len(moving))+moving.astype('<u4').tobytes()+pad(np.round(BL[moving]*16).astype('<i2').tobytes())
print('BLINK',len(moving),'max mm',np.abs(BL).max())
open(OUT+'/girl.bin','wb').write(blob)
img=bpy.data.images.new('atlas',W,H,alpha=True);img.pixels.foreach_set(atlas[::-1].ravel())
img.filepath_raw=OUT+'/girl.webp';img.file_format='WEBP'
try: img.save(quality=86)
except TypeError: img.save()
print("DONE verts",len(P),"tris",I.size//3,"bytes",len(blob))
