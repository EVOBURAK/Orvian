# Blender 5.2 --background --factory-startup --python guide.py -- <output> [test]
# Orvian, a sculpted travel guide. Coordinates are in a 720 point square.
import bpy as b, sys, os, math
from math import sin,cos,pi,radians
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
folder=args[0]
test='test' in args
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
p=b.context.preferences.addons['cycles'].preferences
try:
 p.compute_device_type='OPTIX'
 p.refresh_devices()
 for d in p.devices:d.use=d.type=='OPTIX'
 if any(d.use for d in p.devices):s.cycles.device='GPU'
except Exception:pass
s.cycles.samples=8 if test else 20
s.cycles.use_denoising=True
s.cycles.max_bounces=4
s.cycles.diffuse_bounces=2
s.cycles.use_animated_seed=False
s.render.film_transparent=True
s.render.use_persistent_data=True
s.render.resolution_percentage=100
s.render.resolution_x=s.render.resolution_y=512 if test else 320
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGBA'
s.render.image_settings.compression=10
s.view_settings.view_transform='Khronos PBR Neutral'
s.view_settings.look='None'
s.view_settings.exposure=-.27
s.world=b.data.worlds.new("studio")
s.world.color=(.38,.34,.43)
s.render.fps=60
s.frame_end=60
def lin(h):
 return tuple((int(h[i:i+2],16)/255)**2.2 for i in [0,2,4])
def mat(name,h,r=.44,gradient=None):
 m=b.data.materials.new(name);m.use_nodes=True
 nodes=m.node_tree.nodes
 bs=nodes.get('Principled BSDF')
 bs.inputs['Base Color'].default_value=(*lin(h),1)
 bs.inputs['Roughness'].default_value=r
 bs.inputs['Specular IOR Level'].default_value=.28
 if gradient:
  coord=nodes.new('ShaderNodeTexCoord')
  split=nodes.new('ShaderNodeSeparateXYZ')
  ramp=nodes.new('ShaderNodeValToRGB')
  ramp.color_ramp.interpolation='EASE'
  ramp.color_ramp.elements.remove(ramp.color_ramp.elements[-1])
  for i,(x,c) in enumerate(gradient):
   e=ramp.color_ramp.elements.new(x) if i else ramp.color_ramp.elements[0]
   e.position=x;e.color=(*lin(c),1)
  link=m.node_tree.links.new
  link(coord.outputs['Generated'],split.inputs[0]);link(split.outputs[0],ramp.inputs[0]);link(ramp.outputs[0],bs.inputs['Base Color'])
 return m
def xyz(x,y,z):return Vector(((x-360)/100,(360-y)/100,z/100))
def item(obj,name,c,mt=None,parent=None):
 obj.name=name;obj.location=xyz(*c)
 if mt:obj.data.materials.append(mt)
 if parent:
  obj.parent=parent
  obj.matrix_parent_inverse=parent.matrix_world.inverted()
 return obj
def pivot(name,c,parent=None):
 b.ops.object.empty_add()
 ob=item(b.context.object,name,c,None,parent);b.context.view_layer.update()
 return ob
def roundoff(obj,w):
 mod=obj.modifiers.new("soft edges",'BEVEL')
 mod.width=w/100;mod.segments=5;mod.harden_normals=True
 obj.modifiers.new("surface",'WEIGHTED_NORMAL')
def ball(name,c,r,mt,parent=None,a=0):
 b.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=36)
 ob=item(b.context.object,name,c,mt,parent)
 ob.scale=[v/100 for v in r]
 ob.rotation_euler.z=radians(a)
 for f in ob.data.polygons:f.use_smooth=True
 return ob
def box(name,c,sz,w,mt,parent=None,a=0):
 b.ops.mesh.primitive_cube_add(size=1)
 ob=item(b.context.object,name,c,mt,parent)
 for v in ob.data.vertices:v.co=Vector([v.co[i]*sz[i]/100 for i in range(3)])
 roundoff(ob,w);ob.rotation_euler.z=radians(a);return ob
def tube(name,pts,r,mt,parent=None,ends=True):
 data=b.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=16
 data.bevel_depth=r/100;data.bevel_resolution=5;data.use_fill_caps=True
 line=data.splines.new('BEZIER');line.bezier_points.add(len(pts)-1)
 for v,pos in zip(line.bezier_points,pts):
  v.co=xyz(*pos[:3]);v.handle_left_type=v.handle_right_type='AUTO'
  if len(pos)>3:v.radius=pos[3]
 ob=b.data.objects.new(name,data);s.collection.objects.link(ob)
 item(ob,name,(360,360,0),mt,parent)
 if ends:
  for pt in (pts[0],pts[-1]):ball(name+' cap',pt[:3],(r*(pt[3] if len(pt)>3 else 1),)*3,mt,parent)
 return ob
def panel(name,outline,z,depth,w,mt,parent=None):
 n=len(outline);pts=[xyz(x,y,z+u) for u in (-depth/2,depth/2) for x,y in outline]
 faces=[list(range(n)),list(range(n,2*n))[::-1]]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
 data=b.data.meshes.new(name);data.from_pydata(pts,[],faces)
 ob=b.data.objects.new(name,data);s.collection.objects.link(ob)
 item(ob,name,(360,360,0),mt,parent)
 roundoff(ob,w);return ob
def lathe(name,c,profile,mt,parent=None):
 pts=[];faces=[];n=80
 for j,(y,r,depth) in enumerate(profile):
  for i in range(n):
   ang=i*2*pi/n
   pts.append((r*cos(ang)/100,y/100,depth*sin(ang)/100))
   if j:
    a=(j-1)*n+i;d=(j-1)*n+(i+1)%n
    faces.append((a,a+n,d+n,d))
 data=b.data.meshes.new(name);data.from_pydata(pts,[],faces)
 ob=b.data.objects.new(name,data);s.collection.objects.link(ob);item(ob,name,c,mt,parent)
 for f in data.polygons:f.use_smooth=True
 mod=ob.modifiers.new('clay','SUBSURF');mod.levels=2;mod.render_levels=2
 return ob
def light(loc,energy,size,color,focus=(360,360,0)):
 b.ops.object.light_add(type='AREA',location=xyz(*loc));l=b.context.object
 l.data.energy=energy;l.data.shape='DISK';l.data.size=size/100;l.data.color=lin(color)
 l.rotation_euler=(xyz(*focus)-l.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(0,0,16))
s.camera=b.context.object;s.camera.data.type='ORTHO';s.camera.data.ortho_scale=7.73
light((-150,-260,650),1040,620,'fff1d2')
light((380,500,850),535,540,'ffe8dc')
light((850,300,300),530,420,'aa94ff')
light((540,-300,-380),1550,400,'fff3da')
light((-100,360,0),420,340,'fff1ba')
cream=mat("lemon sherbet","ffe0a1",.49,[(0,'fff1b9'),(.39,'ffcf86'),(.64,'ffc289'),(.84,'c789da'),(1,'7563e8')])
hand=mat('marzipan','ffc57a')
hat=mat('apricot hat','ff760d',.43,[(0,'ff8a0e'),(.5,'ff8c03'),(1,'e45011')])
sole=mat('leather','a44311')
laces=mat('laces','ffd07b')
eyes=mat('eyes','271937',.31)
blush=mat('cheek','fa58ad',.32)
bag=mat('pack','4a2144')
strap=mat('woven','632e57')
grass=mat('meadow','45b045')
moss=mat('moss','328038')
paper=mat('paper','ffb955')
paper2=mat('fold','ff9e30')
line=mat('road','e69230')
pin=mat('coral','f52912',.34)
gold=mat('rays','ff9500')
body=pivot('Body',(355,580,0))
face=pivot('Expression',(350,305,0),body)
cap=pivot('Hat pivot',(350,210,0),body)
pack=pivot('Pack',(520,425,-60),body)
chart=pivot('Map grip',(312,478,202),body)
spark=pivot('Discovery',(128,158,150),body)
# Feet remain planted while the upper body leans.
for x in [268,413]:
 box('Sole',(x,664,4),(141,36,155),17,sole)
 box('Boot',(x,632,2),(130,77,149),37,hat)
 ball('Toe',(x-12,639,57),(61,33,58),hat)
 box('Cuff',(x+6,596,-12),(124,38,126),18,hat)
 for y,z in [(614,108),(633,116)]:
  tube('Lace',[(x-42,y,z),(x-21,y-5,z+2),(x+1,y,z)],6,laces)
box('Pack',(515,423,-103),(235,243,144),64,bag,pack)
box('Pouch',(550,463,-71),(186,59,116),26,strap,pack)
bed=box('Roll',(569,344,-42),(222,149,143),69,grass,pack,-10)
ball('Round end',(625,350,10),(64,79,37),moss,pack,-12)
tube('Rolled edge',[(625+cos(t)*(.7+4.9*t),350+sin(t)*(2+6.0*t),42-t*1.3) for t in [i*.31 for i in range(34)]],13,grass,pack)
tube('Back strap',[(520,386,0),(562,459,-5),(552,509,5)],30,bag,pack)
# Plump, slightly pear-shaped head and body in one continuous surface.
skin=ball('Body and head',(357,357,0),(189,232,160),cream,body)
for v in skin.data.vertices:
 v.co.x*=1-.06*v.co.y+.17*max(0,-v.co.y)**2
 if v.co.y<-.36:v.co.y=-.36-(1-max(0,1-(-v.co.y-.36)/.64)**1.7)*.64
tube('Shoulder strap',[(428,439,115),(465,384,146),(512,380,133),(547,461,104),(533,526,40),(492,549,3)],21,strap,body)
for x,y,z,r in [(426,315,145,10),(445,323,139,5)]:
 ball('Freckle',(x,y,z),(r,r,r*.83),blush,face)
dots=[ball('Eye',(x,y,z),(16,27,11),eyes,face,-10) for x,y,z in [(267,273,136),(355,284,155)]]
lathe('Bucket',(363,211,0),[(-6,119,134),(-4,154,157),(-14,197,192),(-20,229,211),(-24,243,228),(-12,252,235),(6,248,227),(38,222,209),(64,198,190),(73,181,177),(74,174,172),(74,183,179),(108,175,173),(153,151,147),(181,107,105),(198,44,43),(200,0,0)],hat,cap)
# Folded map, with beveled creases and a raised enamel pin.
folds=[[(109,319),(179,324),(230,531),(155,531)],[(175,324),(227,344),(272,545),(225,531)],[(222,344),(314,319),(351,534),(267,545)],[(310,319),(410,323),(438,541),(346,534)]]
for i,q in enumerate(folds):panel("Fold",q,200+(i%2)*1.5,13,5,paper2 if i==1 else paper,chart)
tube('Trail',[(149,460,209),(187,444,209),(203,452,209),(224,440,209),(267,456,209),(305,437,209),(342,448,209),(397,435,209)],2.7,line,chart)
panel('Pin',[(318+37*cos(t),393+37*sin(t)) for t in [pi*.8+i*pi*1.4/48 for i in range(49)]]+[(330,440),(323,449),(317,450),(311,445)],222,19,7,pin,chart)
ball('Pin center',(318,391,234),(14,14,6),laces,chart)
ball('Left hand',(140,449,216),(29,33,26),hand,chart,-8)
tube('Right arm',[(498,423,157,1),(500,457,179,1),(477,480,211,1.03),(427,475,224,.94)],35,hand,chart)
ball('Thumb',(418,455,237),(26,17,17),hand,chart,14)
for a,d in [((46,192,155),(84,191,155)),((62,101,155),(107,135,155)),((142,52,155),(159,93,155))]:
 tube('Spark',[(*a,1),(*d,.53)],22,gold,spark)
def smooth(a,b,t):
 u=max(0,min(1,(t-a)/(b-a)))
 return u*u*(3-2*u)
def pose(i):
 t=i/60
 peek=smooth(.06,.35,t)-smooth(.65,.98,t)
 anticipation=sin(pi*min(t/.17,1))**2
 settle=sin(pi*max(0,min(1,(t-.30)/.36)))**2
 blink=1-.91*(smooth(.05,.117,t)-smooth(.117,.2,t))
 body.rotation_euler.z=radians(-1.4*anticipation+3.9*peek-.85*settle)
 body.location=xyz(355,580+6*anticipation-6*peek+2*settle,0)
 face.location=xyz(350+27*peek,305-9*peek+3*anticipation,11*peek)
 for eye in dots:eye.scale.y=.27*blink
 cap.rotation_euler=(radians(-16-6*peek+1.7*settle),0,radians(-8+1.1*peek))
 chart.location=xyz(312-9*peek,478+17*peek-5*anticipation,202)
 chart.rotation_euler.z=radians(-3.7*peek)
 pack.rotation_euler.z=radians(-2.9*peek+1.2*settle)
 scale=.92-.31*anticipation+.22*settle-.07*sin(2*pi*t)
 spark.scale=(scale,)*3
 spark.location=xyz(123+8*peek,145-9*peek,150)
 spark.rotation_euler.z=radians(4*peek-8*settle)
def render(name):
 s.render.filepath=os.path.join(folder,name+'.png')
 b.ops.render.render(write_still=True)
if __name__=='__main__':
 for i in ([0,26] if test else range(60)):
  pose(i);render(('preview' if test else 'guide')+str(i).zfill(2))
