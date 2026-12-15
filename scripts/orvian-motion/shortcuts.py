# Generate 32 seamless 3D poses for each Discover tile.
import os,sys
sys.dont_write_bytecode=True
sys.path.insert(0,os.path.dirname(os.path.realpath(__file__)))
from guide import *
def reset():
 for ob in list(s.objects):
  if ob.type not in ('CAMERA','LIGHT'):b.data.objects.remove(ob,do_unlink=True)
s.camera.data.ortho_scale=9.68
s.render.resolution_x=240
s.render.resolution_y=200
s.cycles.samples=9
snow=mat('ice','fffefe')
leaf=mat('leaf','139559')
pine=mat('green','086f5a')
sun=mat('gold','ff9606')
sky=mat('cloud','dcf1ff')
stone=mat('sandstone','ed9957')
sand=mat('light','ffce84')
cherry=mat('apple','ed3823')
plum=mat('plum','302254')
wall=mat('plaster','ffe1a5')
def draw(name,f):
 for frame in ([0,14] if test else range(32)):
  f(frame/31)
  render(name+str(frame).zfill(2))
def pulse(t,c=.5,w=.45):
 return max(0,1-abs(c-t)/w)**2*(1+2*min(1,abs(c-t)/w))
def mountain(x,y,z,r,base):
 hill=lathe('Hill',(x,y,z),[(-258,0,0),(-258,322,159),(-194,330,152),(200,68,40),(247,29,25),(251,0,0)],base)
 hill.scale=(r,)*3
 top=lathe('Snow',(x,y,z),[(35,0,0),(48,132,86),(59,168,96),(85,152,91),(226,57,42),(255,29,26),(255,0,0)],snow)
 for v in top.data.vertices:
  v.co.y+=.27*sin(7*math.atan2(v.co.z,v.co.x))*max(0,1-abs(v.co.y-.48)/.85)
 top.scale=(r,)*3
reset()
mountain(552,420,-145,.79,pine);mountain(258,350,30,1.08,leaf)
lightBeam=pivot('Sunrise',(504,212,-270))
ball('Sun',(504,212,-270),(107,107,107),sun,lightBeam)
cloud=pivot('Cloud',(598,214,-60))
for x,y,r in [(523,220,55),(583,186,88),(673,224,50)]:
 ball('Cloud puff',(x,y,-60),(r,r,r),sky,cloud)
box('Cloud base',(596,236,-59),(189,77,96),35,sky,cloud)
def nature(t):
 cloud.location=xyz(598-192*pulse(t,.56,.44),214-36*pulse(t,.33,.3),-60)
 lightBeam.location=xyz(504+32*pulse(t,.49,.45),212-77*pulse(t,.48,.46),-270)
draw('nature',nature)

reset()
portico=pivot('Temple',(360,605,0))
box('Base',(360,627,0),(762,92,230),25,stone,portico)
box('Step',(360,564,0),(701,75,205),19,sand,portico)
pillars=[]
for x in (98,360,622):
 col=pivot('Pillar',(x,544,0),portico);pillars.append(col)
 lathe('Stone',(x,355,0),[(-144,0,0),(-144,64,64),(-138,66,66),(134,55,55),(141,53,53),(141,0,0)],stone,col)
 for y in [512,208]:
  box('Capital',(x,y,0),(189,72,178),16,sand,col)
  box('Lip',(x,y+(-40 if y>355 else 40),0),(154,34,148),13,stone,col)
roof=pivot('Pediment',(360,139,0),portico)
box('Roof',(360,140,0),(732,83,174),18,stone,roof)
box('Cornice',(360,90,0),(760,47,195),15,sand,roof)
portico.rotation_euler=(.12,-.29,.055)
def ruins(t):
 for j,col in enumerate(pillars):
  col.scale.y=1-.22*pulse(t,.26+j*.19,.22)
 roof.location=xyz(360,139-28*pulse(t,.46,.43),0)
 roof.rotation_euler.z=.08*sin(2*pi*t)*pulse(t)
 portico.rotation_euler.y=-.29+ .5*pulse(t)
draw('history',ruins)

reset()
town=pivot('Town',(360,615,0))
homes=[]
def house(x,y,z,w,high=False):
 home=pivot('House',(x,630,z),town);homes.append(home)
 box('House',(x,(630+y)/2,z),(w,630-y,185),21,wall,home)
 if high:
  lathe('Tower roof',(x,y-100,z),[(-115,0,0),(-114,141,138),(-88,128,124),(68,37,37),(149,9,9),(174,0,0)],cherry,home)
  ball('Top',(x,y-251,z),(22,22,22),sun,home)
 else:
  panel('Gable',[(x-w/2,y+4),(x,y-105),(x+w/2,y+4)],z,182,7,wall,home)
  for side in [-1,1]:
   box('Terracotta tile',(x+side*w*.26,y-64,z),(w*.76,47,242),17,cherry,home,side*-36)
 for dx in [-w*.205,w*.205]:
  box('Window',(x+dx,y+75,z+94),(36,81,18),8,plum,home)
 box('Door',(x,577,z+92),(62,113,36),17,stone,home)
 home.rotation_euler.y=-.23
house(127,410,-34,221);house(510,298,0,209,True);house(294,383,143,264)
for x,y in [(613,565),(683,542),(745,579),(32,583)]:
 ball('Cypress',(x,y,103),(56,648-y,61),leaf if x!=683 else pine,town)
def city(t):
 for j,h in enumerate(homes):
  center=.21+.19*j
  h.scale.y=1-.28*pulse(t,center,.20)+.079*pulse(t,center+.19,.16)
 town.rotation_euler.y=.10*sin(2*pi*t)
draw('city',city)
reset()
air=pivot('Balloon',(360,340,0))
envelope=pivot('Envelope',(360,276,0),air)
shell=lathe('Silk',(360,276,0),[(-235,0,0),(-235,85,85),(-181,115,115),(-25,246,246),(118,213,213),(218,112,112),(239,46,46),(240,0,0)],cherry,envelope)
shell.data.materials.append(wall)
for f in shell.data.polygons:
 i=f.index%80
 f.material_index=(i//8)%2
for v in shell.data.vertices:
 q=.96+.073*sin(pi*(v.index%8)/8)
 v.co.x*=q;v.co.z*=q
box('Basket',(360,604,0),(155,94,111),30,stone,air)
box('Basket rim',(360,566,0),(177,32,126),12,sole,air)
for side in [-1,1]:tube('Rope',[(360+side*55,572,0),(360+side*80,480,0)],9,sole,air)
box('Mouth',(360,501,0),(182,36,142),17,cherry,air)
def balloon(t):
 air.location=xyz(360+71*sin(2*pi*t),340-43*pulse(t),0)
 air.rotation_euler.z=-.16*sin(2*pi*t)
 envelope.rotation_euler.y=.6*sin(2*pi*t)
draw('plan',balloon)
