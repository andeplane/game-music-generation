import * as T from 'three';
import type { Look } from './looks';
import { seeded } from './map';

type SkyStyle = {
  look: Look;
  horizon: T.Color;
  night: boolean;
  sunset: boolean;
  square: boolean;
};

function lighting(scene: T.Scene, { look, night, sunset }: SkyStyle) {
  const sun = new T.DirectionalLight(look.light, night ? 1.8 : sunset ? 2.05 : 1.77);
  sun.position.set(-24, sunset ? 19 : 36, 15);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 41, bottom: -38, near: 0.1, far: 118 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.036;
  sun.shadow.bias = -0.00036;
  scene.add(
    new T.HemisphereLight(
      night ? '#bbb7ff' : sunset ? '#ffe1dc' : '#fffaf6',
      night ? '#694cbd' : sunset ? '#dc7688' : '#b3cfdd',
      night ? 1.42 : 1.93,
    ),
    sun,
  );
}

function skyDome(scene: T.Scene, { look, horizon, night, square }: SkyStyle) {
  const sky = new T.Mesh(
    new T.SphereGeometry(220, 48, 20),
    new T.ShaderMaterial({
      uniforms: {
        topColor: { value: new T.Color(look.sky) },
        bottomColor: { value: horizon },
        sunColor: { value: new T.Color(look.sun) },
        square: { value: square },
        night: { value: night },
      },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
  void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;
  uniform vec3 topColor,bottomColor,sunColor;
  uniform bool square,night;
  float rand(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  void main(){
    vec3 n=normalize(ray);
    vec3 sky=mix(bottomColor,topColor,smoothstep(-0.07,0.44,n.y));
    vec3 v=abs(n-normalize(vec3(-.32,.235,-1.)));
    float d=square?max(max(v.x,v.y),v.z):length(v);
    sky=mix(sky,sunColor,.44*exp(-d*7.5)+.42*exp(-d*18.));
    sky=mix(sky,sunColor*1.28,1.-smoothstep(.060,.062,d));
    if(night){
      vec2 p=vec2(atan(n.x,n.z),n.y)*113.;
      float bright=step(.988,rand(floor(p)))*(1.-smoothstep(.0,.16,length(fract(p)-.5)));
      sky+=bright*smoothstep(.03,.18,n.y);
    }
    gl_FragColor=vec4(sky,1.);
    #include <colorspace_fragment>
  }`,
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  return sky;
}

function cloudLayer(scene: T.Scene, { night, sunset, square }: SkyStyle, random: () => number) {
  const groups = 16;
  const pieces = 6;
  const matrix = new T.Object3D();
  const clouds = new T.InstancedMesh(
    square ? new T.BoxGeometry(1.5, 1.5, 1.5) : new T.DodecahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ color: night ? '#534c89' : sunset ? '#ffcf9c' : '#fff9ec', fog: false }),
    groups * pieces,
  );
  for (let i = 0; i < groups; i++) {
    const a = i * 0.3927 + 0.08,
      h = 18 + random() * 25;
    for (let j = 0; j < pieces; j++) {
      const u = a + random() * 0.22;
      matrix.position.set(Math.sin(u) * 110, h + random() * 2, Math.cos(u) * 110);
      matrix.scale.set(6 + random() * 9, 0.7 + random() ** 2 * 3, 4 + random() * 5);
      matrix.rotation.y = u;
      matrix.updateMatrix();
      clouds.setMatrixAt(i * pieces + j, matrix.matrix);
    }
  }
  scene.add(clouds);
  return clouds;
}

function ocean(scene: T.Scene, { look, horizon }: SkyStyle) {
  const water = new T.PlaneGeometry(342, 342);
  water.rotateX(-Math.PI / 2);
  const clock = { value: 0 };
  const sea = new T.Mesh(
    water,
    new T.ShaderMaterial({
      uniforms: {
        time: clock,
        deep: { value: new T.Color(look.sea) },
        shallow: { value: new T.Color(look.shallows) },
        mist: { value: horizon },
      },
      vertexShader: `varying vec3 w; void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 w; uniform float time;uniform vec3 deep,shallow,mist;
  void main(){
    vec2 p=w.xz;
    float a=atan(p.y,p.x);
    float bay=20.*exp(-pow(abs((p.y-3.)/14.),2.))*smoothstep(6.,31.,-p.x);
    float s=length(p*vec2(1.,.93))-48.-3.*sin(a*3.)-2.8*cos(a*5.)-1.4*sin(a*9.)+bay;
    float wave=sin(p.y*4.3+time*1.4+sin(p.x*1.4))+sin(p.x*1.8+p.y*3.7+time*.75);
    vec3 c=mix(shallow,deep,smoothstep(.4,15.,s+wave*.21));
    c+=.039*wave+smoothstep(1.86,1.98,wave)*.26;
    c=mix(c,vec3(.91,1.,1.),.82*(1.-smoothstep(.0,.46,s+.23*wave))+.46*(1.-smoothstep(.03,.18,abs(s-1.2-.31*sin(time)-wave*.16))));
    gl_FragColor=vec4(mix(c,mist,smoothstep(16.,117.,distance(cameraPosition,w))),1.);
    #include <colorspace_fragment>
  }`,
    }),
  );
  scene.add(sea);
  return clock;
}

function particles(scene: T.Scene, { look, night }: SkyStyle, random: () => number) {
  const motes = new Float32Array((night || look.id === 'bloom' ? 1400 : 600) * 3);
  for (let i = 0; i < motes.length; i += 3) {
    motes[i] = random() * 65 - 32;
    motes[i + 1] = random() * 8 + 4;
    motes[i + 2] = random() * 66 - 31;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(motes, 3));
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      color: night ? '#9fffff' : look.id === 'bloom' ? '#ffceea' : '#fff3a0',
      size: night ? 0.11 : 0.068,
      transparent: true,
      opacity: 0.87,
      depthWrite: false,
    }),
  );
  scene.add(dust);
  return dust;
}

export function atmosphere(scene: T.Scene, look: Look) {
  const night = look.id === 'moon',
    sunset = look.id === 'ember',
    square = look.shape === 'block';
  const horizon = new T.Color(look.horizon);
  scene.fog = new T.FogExp2(horizon, night ? 0.016 : 0.0128);
  const style = { look, horizon, night, sunset, square };
  lighting(scene, style);
  const sky = skyDome(scene, style);
  const random = seeded(659);
  const clouds = cloudLayer(scene, style, random);
  const clock = ocean(scene, style);
  const dust = particles(scene, style, random);
  return (camera: T.Camera, t: number) => {
    sky.position.copy(camera.position);
    clouds.rotation.y = t * 0.0015;
    clock.value = t;
    dust.position.set(Math.sin(t * 0.35), 0.39 * Math.sin(t * 0.7), (t % 20) * 0.06);
  };
}
