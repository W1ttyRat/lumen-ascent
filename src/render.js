// Rendering: sky, sun + shadows, atmosphere, image based light and the post pipeline.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { rng, clamp } from './util.js';

/* ------------------------------------------------------------------ fog */
// Float32Arrays survive UniformsUtils.clone() by reference, so every material shares these.
// All zero = plain three.js fog, so custom ShaderMaterials with fog keep working.
const FOG = {
  uFogSun: { value: new Float32Array(4) },    // sun direction, inscatter amount
  uFogSunCol: { value: new Float32Array(4) }, // inscatter colour, lobe power
  uFogH: { value: new Float32Array(4) },      // reference height, density, falloff 1/m, max opacity
};
const FOG_FN = /* glsl */`
vec3 fogTint( vec3 base, vec3 dir ) {
  float s = max( dot( dir, uFogSun.xyz ), 0.0 );
  float lobe = uFogSun.w * ( pow( s + 1e-4, max( uFogSunCol.w, 1.0 ) ) * 0.8 + s * s * 0.2 );
  return base + uFogSunCol.rgb * lobe;
}
`;
const FOG_UNI = `uniform vec4 uFogSun; uniform vec4 uFogSunCol; uniform vec4 uFogH;`;

function patchChunks() {
  const C = THREE.ShaderChunk;
  if (C.__lumenFog) return;
  C.__lumenFog = '';
  C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
  C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = mvPosition.xyz * mat3( viewMatrix );
#endif`;
  C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  ${FOG_UNI}
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${FOG_FN}
#endif`;
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  {
    float fd = max( length( vFogRay ), vFogDepth );
    vec3 fdir = vFogRay / max( fd, 1e-3 );
    #ifdef FOG_EXP2
      float fogT = exp( - fogDensity * fogDensity * fd * fd );
    #else
      float fogT = 1.0 - smoothstep( fogNear, fogFar, fd );
    #endif
    if ( uFogH.y > 0.0 ) {
      float k = uFogH.z;
      float t = fdir.y * fd * k;
      float integral = abs( t ) > 1e-3 ? ( 1.0 - exp( - clamp( t, -12.0, 40.0 ) ) ) / t : 1.0;
      float od = uFogH.y * exp( - max( cameraPosition.y - uFogH.x, -20.0 ) * k ) * fd * integral;
      fogT *= mix( 1.0, exp( - min( od, 30.0 ) ), uFogH.w );
    }
    gl_FragColor.rgb = mix( fogTint( fogColor, fdir ), gl_FragColor.rgb, clamp( fogT, 0.0, 1.0 ) );
  }
#endif`;
  // fade the shadow map out at its border instead of cutting a hard line across the ground
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(
    'return mix( 1.0, shadow, shadowIntensity );',
    `vec2 sEdge = abs( shadowCoord.xy * 2.0 - 1.0 );
    return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.82, 0.98, max( sEdge.x, sEdge.y ) ) ) );`);
  Object.assign(THREE.UniformsLib.fog, FOG);
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) Object.assign(u, FOG); }
}
patchChunks();

/* ------------------------------------------------------------------ sky */
function skyNoise() { // 256^2 tiling: R fbm, G fbm, B ridged fbm, A fine
  const N = 256, data = new Uint8Array(N * N * 4), r = rng(7331);
  const layer = (o0, oct, ridged) => {
    const out = new Float32Array(N * N); let amp = 1, tot = 0;
    for (let o = 0, P = o0; o < oct && P <= 128; o++, P *= 2) {
      const gx = new Float32Array(P * P), gy = new Float32Array(P * P);
      for (let i = 0; i < P * P; i++) { const a = r() * 6.2832; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
      const f = P / N;
      for (let y = 0; y < N; y++) {
        const fy = (y + 0.5) * f, yi = fy | 0, dy = fy - yi, y1 = (yi + 1) % P, v = dy * dy * dy * (dy * (dy * 6 - 15) + 10);
        for (let x = 0; x < N; x++) {
          const fx = (x + 0.5) * f, xi = fx | 0, dx = fx - xi, x1 = (xi + 1) % P, u = dx * dx * dx * (dx * (dx * 6 - 15) + 10);
          const a = yi * P + xi, b = yi * P + x1, c = y1 * P + xi, d = y1 * P + x1;
          const n0 = gx[a] * dx + gy[a] * dy, n1 = gx[b] * (dx - 1) + gy[b] * dy, n2 = gx[c] * dx + gy[c] * (dy - 1), n3 = gx[d] * (dx - 1) + gy[d] * (dy - 1);
          let n = (n0 + (n1 - n0) * u) * (1 - v) + (n2 + (n3 - n2) * u) * v; n *= 1.45;
          out[y * N + x] += amp * (ridged ? 1 - 2 * Math.abs(n) : n);
        }
      }
      tot += amp; amp *= 0.5;
    }
    let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    return out;
  };
  const L = [layer(4, 6), layer(3, 6), layer(4, 5, true), layer(16, 4)];
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = L[c][i] * 255;
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }`;

const SKY_FRAG = /* glsl */`
varying vec3 vDir;
uniform sampler2D tNoise;
uniform vec3 uTop, uHorizon, uBottom, uSunCol, uSunDir, uCloudCol, uFogCol, uRidgeCol, uAuroraA, uAuroraB;
uniform float uSunSize, uClouds, uStars, uAurora, uTime, uEnv, uRidge, uHaze;
${FOG_UNI}
${FOG_FN}
vec4 sn( vec2 p ) { p = p * 256.0 + 0.5; vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return texture2D( tNoise, ( i + f - 0.5 ) / 256.0 ); }
vec4 sn0( vec2 p ) { p = p * 256.0 + 0.5; vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return textureLod( tNoise, ( i + f - 0.5 ) / 256.0, 0.0 ); }
float h31( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }

float cloudD( vec2 p, float lod ) {
  vec2 w = vec2( uTime * 0.0016, uTime * 0.0007 );
  vec4 a = sn( p * 0.060 + w );
  p += ( a.gb - 0.5 ) * 0.55;
  float d = a.r * 0.62 + sn( p * 0.19 + w * 2.2 ).g * 0.30;
  if ( lod > 0.5 ) d += ( sn( p * 0.62 + w * 4.0 ).r - 0.5 ) * 0.20 + ( sn( p * 1.9 + w * 7.0 ).a - 0.5 ) * 0.085;
  return d + 0.04;
}
float starLayer( vec3 d, float scale, float dens ) {
  vec3 p = d * scale, c = floor( p ), f = fract( p ) - 0.5;
  float r = h31( c );
  if ( r > dens ) return 0.0;
  vec3 o = vec3( h31( c + 11.3 ), h31( c + 47.7 ), h31( c + 91.1 ) ) - 0.5;
  float q = length( f - o * 0.6 );
  float mag = h31( c + 5.5 ); mag = 0.15 + mag * mag * mag * 2.2;
  float tw = 0.75 + 0.25 * sin( uTime * ( 1.0 + 3.0 * o.x ) + r * 900.0 );
  return mag * tw * smoothstep( 0.16, 0.0, q );
}
vec3 aurora( vec3 d ) {
  vec3 acc = vec3( 0.0 ), avg = vec3( 0.0 );
  float jit = h31( vec3( gl_FragCoord.xy, 3.7 ) );
  for ( int i = 0; i < AURORA_STEPS; i ++ ) {
    float s = ( float( i ) + jit ) / float( AURORA_STEPS );
    float h = 0.85 + s * 0.42;
    vec2 p = d.xz * ( h / ( d.y + 0.22 ) );
    vec2 w = sn0( p * 0.045 + uTime * 0.0011 ).rg - 0.5;
    p += w * 2.1;
    float n = sn0( vec2( p.x * 0.055 + uTime * 0.0009, p.y * 0.085 + 0.37 ) ).r - 0.5;
    float band = ( exp( - n * n * 1500.0 ) + 0.12 * exp( - n * n * 260.0 ) );
    float rays = 0.45 + 0.9 * sn0( vec2( p.x * 0.85 + uTime * 0.004, p.y * 0.05 ) ).g;
    float patchy = smoothstep( 0.44, 0.70, sn0( p * 0.032 + 0.61 ).r );
    float prof = smoothstep( 0.0, 0.20, s ) * 1.15 * exp( - s * 3.6 );
    vec3 c = mix( uAuroraA, uAuroraB, smoothstep( 0.08, 0.75, s ) );
    acc += c * band * rays * patchy * prof;
  }
  return acc * ( 11.0 / float( AURORA_STEPS ) ) * smoothstep( 0.02, 0.22, d.y );
}
vec3 ridges( vec3 col, vec3 d, vec3 fogc ) {
  vec2 a = normalize( d.xz + 1e-5 ); float el = d.y / max( length( d.xz ), 1e-3 );
  float aa = fwidth( el ) * 0.8 + 1e-5;
  for ( int i = 0; i < 3; i ++ ) {
    float fi = float( i );
    vec2 o = vec2( 0.13 + fi * 0.37, 0.71 - fi * 0.23 );
    float s = 0.16 + fi * 0.05;
    vec4 n1 = sn0( a * s + o );
    float n = n1.b * 0.55 + sn0( a * s * 3.1 + o.yx ).b * 0.27 + sn0( a * s * 9.7 + o ).b * 0.11 + sn0( a * s * 27.0 + o ).b * 0.045;
    float hgt = uRidge * ( ( 0.215 - fi * 0.055 ) * n * n * 1.9 - 0.012 );
    float m = smoothstep( hgt + aa, hgt - aa, el );
    float body = clamp( el / max( hgt, 1e-3 ), 0.0, 1.0 );
    vec3 rc = mix( uRidgeCol * ( 0.85 + 0.5 * n1.g ), fogc, clamp( 0.80 - fi * 0.17 + ( 1.0 - body ) * 0.35, 0.0, 1.0 ) );
    col = mix( col, rc, m );
  }
  return col;
}
void main() {
  vec3 d = normalize( vDir );
  float h = max( d.y, 0.0 );
  float mu = dot( d, uSunDir ), mp = max( mu, 0.0 );
  vec3 col = mix( uHorizon, uTop, 1.0 - exp( - h * 3.4 ) );
  // broad mie glow hugging the horizon around the sun, then a tight halo
  float low = exp( - h * 4.0 );
  col += uSunCol * ( pow( mp, 5.0 ) * 0.10 * ( 0.35 + low ) + pow( mp, 40.0 ) * 0.26 + pow( mp, 350.0 ) * 0.8 + ( uStars > 0.45 ? 0.0 : pow( mp, 2600.0 ) * 5.0 ) );
  float night = clamp( uStars, 0.0, 1.0 );
  vec3 back = vec3( 0.0 );
  if ( uStars > 0.0 && d.y > -0.05 && uEnv < 0.5 ) {
    float s = starLayer( d, 95.0, 0.16 ) + starLayer( d.zxy, 210.0, 0.09 ) * 0.45;
    float mw = exp( - pow( dot( d, normalize( vec3( 0.55, 0.35, -0.75 ) ) ) * 3.4, 2.0 ) );
    vec4 mn = sn( d.xz * 0.9 + d.y * 0.4 );
    back += vec3( 0.80, 0.89, 1.0 ) * s * 1.5 * uStars * smoothstep( 0.0, 0.25, h );
    back += vec3( 0.20, 0.25, 0.42 ) * mw * mn.r * mn.r * mn.b * 0.42 * uStars * smoothstep( 0.05, 0.4, h );
  }
  float ang = acos( clamp( mu, -1.0, 1.0 ) ), rad = 0.018 * uSunSize;
  float disc = smoothstep( rad, rad * ( uStars > 0.45 ? 0.95 : 0.72 ), ang );
  if ( uEnv < 0.5 && disc > 0.0 ) {
    if ( night > 0.45 ) { // moon
      vec3 t = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uSunDir ) ), b = cross( uSunDir, t );
      vec2 q = vec2( dot( d, t ), dot( d, b ) ) / rad;
      float maria = sn( q * 0.055 + 0.3 ).r * 0.7 + sn( q * 0.21 ).g * 0.3;
      float shade = 0.40 + 0.75 * smoothstep( 0.33, 0.66, maria );
      shade *= sqrt( max( 1.0 - dot( q, q ) * 0.75, 0.0 ) );
      back *= 1.0 - disc; col += uSunCol * disc * shade * 3.2;
    } else col += uSunCol * disc * 26.0 * ( 0.4 + 0.6 * sqrt( max( 1.0 - pow( ang / rad, 2.0 ), 0.0 ) ) );
  }
  if ( uAurora > 0.0 && d.y > 0.0 ) back += aurora( d ) * uAurora * ( uEnv > 0.5 ? 0.6 : 1.0 );
  // clouds
  float cov = 0.0; vec3 cc = vec3( 0.0 );
  if ( uClouds > 0.0 && d.y > 0.01 ) {
    vec2 p = d.xz * ( 3.4 / ( d.y + 0.13 ) );
    float th = mix( 0.70, 0.36, uClouds );
    float dn = cloudD( p, 1.0 ) - th;
    cov = smoothstep( 0.0, 0.17, dn );
    if ( cov > 0.001 ) {
      vec2 toSun = uSunDir.xz / ( length( uSunDir.xz ) + 0.3 );
      float occ = max( cloudD( p + toSun * 0.34, 1.0 ) - th, 0.0 ) + max( cloudD( p + toSun * 0.95, 0.0 ) - th, 0.0 ) * 0.8;
      float lit = exp( - occ * 7.5 );
      float edge = exp( - max( dn, 0.0 ) * 9.0 );
      float phase = 0.30 + 0.45 * mp * mp + 1.9 * pow( mp, 14.0 ) * edge;
      vec3 amb = mix( uHorizon, uTop, 0.45 ) * 0.62 + uCloudCol * 0.10;
      cc = amb * ( 0.55 + 0.45 * edge ) + uCloudCol * uSunCol * lit * phase * 0.85;
      cov *= smoothstep( 0.015, 0.16, d.y ) * 0.96;
    }
  }
  col = mix( col + back, cc, cov );
  // atmosphere at the horizon matches the scene fog so distant terrain melts into it
  vec3 fogc = fogTint( uFogCol, normalize( vec3( d.x, min( d.y, 0.02 ), d.z ) ) );
  if ( uRidge > 0.0 && uEnv < 0.5 && d.y < 0.5 && d.y > -0.1 ) col = ridges( col, d, fogc );
  col = mix( col, fogc, d.y > 0.0 ? exp( - h * uHaze ) * 0.9 : 0.9 + 0.1 * smoothstep( 0.0, -0.02, d.y ) );
  vec3 below = mix( fogc, uBottom, uEnv > 0.5 ? smoothstep( 0.0, -0.25, d.y ) : smoothstep( -0.1, -0.8, d.y ) );
  col = mix( col, below, smoothstep( 0.0, -0.02, d.y ) );
  if ( uEnv > 0.5 ) col = min( col, vec3( 14.0 ) );
  gl_FragColor = vec4( max( col, 0.0 ), 1.0 );
}`;

/* ------------------------------------------------------------- post passes */
const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const post = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
const hdrTarget = (type = THREE.HalfFloatType, format = THREE.RGBAFormat) => { const t = new THREE.WebGLRenderTarget(4, 4, { type, format, depthBuffer: false }); t.texture.generateMipmaps = false; return t; };

/** Draws the scene once into the composer's (MSAA) buffer; its resolved depth feeds AO and shafts. */
class ScenePass extends Pass {
  constructor(scene, camera) { super(); this.scene = scene; this.camera = camera; this.needsSwap = false; }
  render(r, w, read) { r.setRenderTarget(read); r.clear(true, true, true); r.render(this.scene, this.camera); }
}

/** GTAO from the scene depth buffer at half resolution (no second scene pass, foliage cut-outs stay correct). */
class AOPass extends Pass {
  constructor(camera) {
    super(); this.needsSwap = false; this.camera = camera; this.quad = new FullScreenQuad();
    this.a = hdrTarget(THREE.HalfFloatType, THREE.RGFormat); this.b = hdrTarget(THREE.HalfFloatType, THREE.RGFormat);
    this.mat = post({ tDepth: { value: null }, uProj: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.1 } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNF, uTexel; uniform float uRadius;
      float lz( vec2 uv ) { float d = textureLod( tDepth, uv, 0.0 ).r; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
      vec3 vp( vec2 uv, float z ) { return vec3( ( uv * 2.0 - 1.0 ) * uProj.xy * z, - z ); }
      void main() {
        float z = lz( vUv );
        if ( z > 90.0 ) { gl_FragColor = vec4( 1.0, z, 0.0, 1.0 ); return; }
        vec3 p = vp( vUv, z );
        vec2 tx = vec2( uTexel.x, 0.0 ), ty = vec2( 0.0, uTexel.y );
        vec3 l = vp( vUv - tx, lz( vUv - tx ) ), r = vp( vUv + tx, lz( vUv + tx ) ), b = vp( vUv - ty, lz( vUv - ty ) ), t = vp( vUv + ty, lz( vUv + ty ) );
        vec3 dx = abs( r.z - p.z ) < abs( p.z - l.z ) ? r - p : p - l;
        vec3 dy = abs( t.z - p.z ) < abs( p.z - b.z ) ? t - p : p - b;
        vec3 n = normalize( cross( dx, dy ) ), V = normalize( - p );
        p += n * z * 0.0015;
        float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        float ig2 = fract( ign * 7.13 + 0.37 );
        vec2 rs = min( uRadius / ( z * uProj.xy * 2.0 ), vec2( 0.14 ) );
        float vis = 0.0;
        for ( int i = 0; i < SLICES; i ++ ) {
          float phi = ( float( i ) + ign ) * 3.14159265 / float( SLICES );
          vec2 om = vec2( cos( phi ), sin( phi ) );
          vec3 dirV = vec3( om, 0.0 ), od = dirV - V * dot( dirV, V ), ax = normalize( cross( dirV, V ) );
          vec3 pn = n - ax * dot( n, ax ); float pl = length( pn ) + 1e-5;
          float cn = clamp( dot( pn, V ) / pl, -1.0, 1.0 ), na = sign( dot( od, pn ) ) * acos( cn );
          float c0 = -1.0, c1 = -1.0;
          for ( int j = 0; j < STEPS; j ++ ) {
            float s = ( float( j ) + 0.35 + ig2 * 0.65 ) / float( STEPS ); s *= s;
            vec2 o = om * rs * s + om * uTexel;
            vec3 a = vp( vUv + o, lz( vUv + o ) ) - p, c = vp( vUv - o, lz( vUv - o ) ) - p;
            float la = length( a ), lc = length( c );
            c1 = max( c1, mix( -1.0, dot( a / la, V ), clamp( 2.0 - 2.0 * la / uRadius, 0.0, 1.0 ) ) );
            c0 = max( c0, mix( -1.0, dot( c / lc, V ), clamp( 2.0 - 2.0 * lc / uRadius, 0.0, 1.0 ) ) );
          }
          float h0 = na + clamp( - acos( c0 ) - na, -1.5708, 1.5708 ), h1 = na + clamp( acos( c1 ) - na, -1.5708, 1.5708 );
          float sn = sin( na );
          vis += pl * 0.25 * ( ( cn + 2.0 * h0 * sn - cos( 2.0 * h0 - na ) ) + ( cn + 2.0 * h1 * sn - cos( 2.0 * h1 - na ) ) );
        }
        vis = clamp( vis / float( SLICES ), 0.0, 1.0 );
        gl_FragColor = vec4( mix( vis, 1.0, smoothstep( 45.0, 90.0, z ) ), z, 0.0, 1.0 );
      }`, { SLICES: 2, STEPS: 4 });
    this.blur = post({ tA: { value: null }, uDir: { value: new THREE.Vector2() } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 uDir;
      void main() {
        vec2 c = texture2D( tA, vUv ).rg; float s = c.r, w = 1.0;
        for ( int i = -3; i <= 3; i ++ ) { if ( i == 0 ) continue;
          vec2 q = texture2D( tA, vUv + uDir * float( i ) ).rg;
          float k = exp( - abs( q.g - c.g ) * 14.0 / ( 0.4 + c.g * 0.12 ) ) * ( 1.0 - abs( float( i ) ) * 0.16 );
          s += q.r * k; w += k; }
        gl_FragColor = vec4( s / w, c.g, 0.0, 1.0 );
      }`);
  }
  setSize(w, h) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.a.setSize(w, h); this.b.setSize(w, h); this.mat.uniforms.uTexel.value.set(1 / w, 1 / h); }
  render(r, w, read) {
    const u = this.mat.uniforms, c = this.camera, e = c.projectionMatrix.elements;
    u.tDepth.value = read.depthTexture; u.uProj.value.set(1 / e[0], 1 / e[5], 0, 0); u.uNF.value.set(c.near, c.far);
    this.quad.material = this.mat; r.setRenderTarget(this.a); this.quad.render(r);
    this.quad.material = this.blur; const b = this.blur.uniforms;
    b.tA.value = this.a.texture; b.uDir.value.set(1 / this.a.width, 0); r.setRenderTarget(this.b); this.quad.render(r);
    b.tA.value = this.b.texture; b.uDir.value.set(0, 1 / this.a.height); r.setRenderTarget(this.a); this.quad.render(r);
  }
}

/** UnrealBloom with a soft-knee, firefly-safe prefilter. The result stays in its own target; the grade adds it. */
class BloomPass extends UnrealBloomPass {
  constructor() {
    super(new THREE.Vector2(64, 64), 0.5, 0.6, 1);
    this.div = 1;
    this.materialHighPassFilter.dispose();
    this.materialHighPassFilter = post({ tDiffuse: { value: null }, luminosityThreshold: { value: 1 }, uExposure: { value: 1 }, uTexel: { value: new THREE.Vector2() } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse; uniform float luminosityThreshold, uExposure; uniform vec2 uTexel;
      vec4 tap( vec2 o ) { vec3 c = max( texture2D( tDiffuse, vUv + o * uTexel ).rgb, 0.0 ) * uExposure; c = min( c, vec3( 24.0 ) ); return vec4( c, 1.0 ) / ( 1.0 + max( c.r, max( c.g, c.b ) ) ); }
      void main() {
        vec4 s = tap( vec2( -1.0, -1.0 ) ) + tap( vec2( 1.0, -1.0 ) ) + tap( vec2( -1.0, 1.0 ) ) + tap( vec2( 1.0, 1.0 ) );
        vec3 c = s.rgb / s.a; float br = max( c.r, max( c.g, c.b ) );
        float kn = luminosityThreshold * 0.5 + 1e-4;
        float soft = clamp( br - luminosityThreshold + kn, 0.0, 2.0 * kn ); soft = soft * soft / ( 4.0 * kn );
        gl_FragColor = vec4( c * max( soft, br - luminosityThreshold ) / max( br, 1e-4 ), 1.0 );
      }`);
    this.highPassUniforms = this.materialHighPassFilter.uniforms;
  }
  get texture() { return this.renderTargetsHorizontal[0].texture; }
  setSize(w, h) { super.setSize(Math.max(32, w / this.div), Math.max(32, h / this.div)); this.highPassUniforms?.uTexel.value.set(1 / w * this.div, 1 / h * this.div); }
  render(r, w, read) {
    const q = this.fsQuad, draw = (m, t) => { q.material = m; r.setRenderTarget(t); q.render(r); };
    this.highPassUniforms.tDiffuse.value = read.texture; this.highPassUniforms.luminosityThreshold.value = this.threshold;
    draw(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms;
      u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; draw(m, this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; draw(m, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i];
    }
    const c = this.compositeMaterial.uniforms; c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius;
    draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
  }
}

/** Screen-space radial light shafts at quarter resolution, two 8-tap passes (64 effective samples). */
class ShaftPass extends Pass {
  constructor() {
    super(); this.needsSwap = false; this.quad = new FullScreenQuad(); this.a = hdrTarget(); this.b = hdrTarget(); this.sun = new THREE.Vector2();
    this.active = false; this.aspect = 1;
    this.mask = post({ tDepth: { value: null }, tScene: { value: null }, uSun: { value: this.sun }, uAspect: { value: 1 }, uTexel: { value: new THREE.Vector2() } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tDepth, tScene; uniform vec2 uSun, uTexel; uniform float uAspect;
      float sky( vec2 o ) { return step( 0.99999, texture2D( tDepth, vUv + o * uTexel ).r ); }
      void main() {
        float s = ( sky( vec2( -1.0 ) ) + sky( vec2( 1.0 ) ) + sky( vec2( -1.0, 1.0 ) ) + sky( vec2( 1.0, -1.0 ) ) ) * 0.25;
        float d = length( ( vUv - uSun ) * vec2( uAspect, 1.0 ) );
        float lum = dot( texture2D( tScene, vUv ).rgb, vec3( 0.3, 0.5, 0.2 ) );
        s *= exp( - d * d * 7.0 ) * clamp( lum * 1.2, 0.0, 1.0 );
        vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.06 ), vUv ) * smoothstep( vec2( 0.0 ), vec2( 0.06 ), 1.0 - vUv );
        gl_FragColor = vec4( vec3( s * e.x * e.y ), 1.0 );
      }`);
    this.blur = post({ tA: { value: null }, uSun: { value: this.sun }, uLen: { value: 1 } }, /* glsl */`
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 uSun; uniform float uLen;
      void main() {
        vec2 st = ( uSun - vUv ) * uLen / 8.0, p = vUv; float s = 0.0, w = 0.0, k = 1.0;
        for ( int i = 0; i < 8; i ++ ) { s += texture2D( tA, p ).r * k; w += k; k *= 0.94; p += st; }
        gl_FragColor = vec4( vec3( s / w ), 1.0 );
      }`);
  }
  get texture() { return this.a.texture; }
  setSize(w, h) { this.aspect = w / h; w = Math.max(1, w >> 2); h = Math.max(1, h >> 2); this.a.setSize(w, h); this.b.setSize(w, h); this.mask.uniforms.uTexel.value.set(1 / w, 1 / h).multiplyScalar(0.25); }
  render(r, w, read) {
    if (!this.active) return;
    const m = this.mask.uniforms, b = this.blur.uniforms;
    m.tDepth.value = read.depthTexture; m.tScene.value = read.texture; m.uAspect.value = this.aspect;
    this.quad.material = this.mask; r.setRenderTarget(this.a); this.quad.render(r);
    this.quad.material = this.blur;
    b.tA.value = this.a.texture; b.uLen.value = 0.72; r.setRenderTarget(this.b); this.quad.render(r);
    b.tA.value = this.b.texture; b.uLen.value = 0.72 / 8; r.setRenderTarget(this.a); this.quad.render(r);
  }
}

const GRADE_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tBloom, tAO, tShafts;
uniform vec2 uTexel, uSunUv;
uniform vec3 uTint, uShaftCol, uGlowCol;
uniform float uExposure, uSaturation, uContrast, uVignette, uGrain, uTime, uAspect, uAOOn, uDamage, uGlow, uHeal, uFade;
uniform vec4 uWave; // centre uv, radius, strength
vec3 fit( vec3 c ) { // ACES (Hill fit)
  const mat3 A = mat3( vec3( 0.59719, 0.07600, 0.02840 ), vec3( 0.35458, 0.90834, 0.13383 ), vec3( 0.04823, 0.01566, 0.83777 ) );
  const mat3 B = mat3( vec3( 1.60475, -0.10208, -0.00327 ), vec3( -0.53108, 1.10813, -0.07276 ), vec3( -0.07367, -0.00605, 1.07602 ) );
  c = A * ( c / 0.6 );
  c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
  return clamp( B * c, 0.0, 1.0 );
}
vec3 srgb( vec3 c ) { return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - 0.055, c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) ); }
vec3 scene( vec2 uv ) { return min( max( texture2D( tScene, uv ).rgb, 0.0 ), 400.0 ); }
float lumaT( vec2 uv ) { vec3 c = scene( uv ) * uExposure; float l = dot( c, vec3( 0.3, 0.59, 0.11 ) ); return sqrt( l / ( 1.0 + l ) ); }
vec3 aaScene( vec2 uv ) {
#ifdef FXAA
  float nw = lumaT( uv + vec2( -0.5, -0.5 ) * uTexel ), ne = lumaT( uv + vec2( 0.5, -0.5 ) * uTexel ), sw = lumaT( uv + vec2( -0.5, 0.5 ) * uTexel ), se = lumaT( uv + vec2( 0.5 ) * uTexel );
  float lo = min( min( nw, ne ), min( sw, se ) ), hi = max( max( nw, ne ), max( sw, se ) );
  if ( hi - lo > max( 0.04, hi * 0.11 ) ) {
    vec2 dir = vec2( - ( ( nw + ne ) - ( sw + se ) ), ( nw + sw ) - ( ne + se ) );
    float inv = 1.0 / ( min( abs( dir.x ), abs( dir.y ) ) + max( ( nw + ne + sw + se ) * 0.03, 0.008 ) );
    dir = clamp( dir * inv, -6.0, 6.0 ) * uTexel;
    vec3 a = scene( uv - dir / 6.0 ), b = scene( uv + dir / 6.0 );
    a /= 1.0 + max( a.r, max( a.g, a.b ) ) * uExposure; b /= 1.0 + max( b.r, max( b.g, b.b ) ) * uExposure;
    vec3 m = ( a + b ) * 0.5; return m / max( 1.0 - max( m.r, max( m.g, m.b ) ) * uExposure, 0.004 );
  }
#endif
  return scene( uv );
}
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() {
  vec2 uv = vUv, ctr = ( vUv - 0.5 ) * vec2( uAspect, 1.0 );
  float ring = 0.0;
  if ( uWave.w > 0.001 ) {
    vec2 d = ( vUv - uWave.xy ) * vec2( uAspect, 1.0 ); float l = length( d ) + 1e-4;
    float x = ( l - uWave.z ) / 0.11; ring = exp( - x * x ) * uWave.w;
    uv -= d / l * vec2( 1.0 / uAspect, 1.0 ) * x * ring * 0.045;
  }
  vec3 c = aaScene( uv );
#ifdef CA
  { vec2 o = ( uv - 0.5 ) * ( ring * 0.012 + uDamage * 0.006 ); if ( dot( o, o ) > 1e-9 ) { c.r = scene( uv + o ).r; c.b = scene( uv - o ).b; } }
#endif
  if ( uAOOn > 0.0 ) {
    float ao = texture2D( tAO, uv ).r;
    ao = mix( ao, 1.0, smoothstep( 0.8, 2.5, dot( c, vec3( 0.3333 ) ) * uExposure ) );
    vec3 alb = clamp( c * uExposure, 0.0, 0.6 );
    c *= mix( vec3( 1.0 ), max( vec3( ao ), ao * ( 1.0 - ( 1.0 - ao ) * ( 1.0 - alb ) ) ), uAOOn );
  }
#ifdef SHAFTS
  c += uShaftCol * texture2D( tShafts, uv ).r;
#endif
  c *= uExposure;
  c += texture2D( tBloom, uv ).rgb;
  float r2 = dot( ctr, ctr );
  c += uGlowCol * uGlow * ( 0.03 + 0.55 * smoothstep( 0.08, 0.85, r2 ) ) + uGlowCol * ring * 0.10;
  c += vec3( 0.10, 0.55, 0.25 ) * uHeal * smoothstep( 0.10, 0.95, r2 );
  c = srgb( fit( c * uTint ) );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = max( mix( vec3( l ), c, uSaturation * ( 1.0 - uDamage * 0.35 ) ), 0.0 );
  vec3 k = c * c * ( 3.0 - 2.0 * c ); // contrast > 1 blends toward an S curve, < 1 flattens
  c = uContrast >= 1.0 ? mix( c, k, clamp( ( uContrast - 1.0 ) * 2.0, 0.0, 1.0 ) ) : mix( vec3( 0.42 ), c, uContrast );
  c *= 1.0 - uVignette * smoothstep( 0.12, 1.05, r2 );
  float dv = smoothstep( 0.16, 0.85, r2 + uDamage * 0.10 ) * uDamage;
  c = mix( c, vec3( 0.42, 0.008, 0.012 ) * ( 0.5 + l ), clamp( dv, 0.0, 0.88 ) );
  c += ( hash( gl_FragCoord.xy + fract( uTime * 7.31 ) * 317.0 ) - 0.5 ) * uGrain * ( 1.0 - l * 0.6 );
  gl_FragColor = vec4( c * uFade, 1.0 );
}`;

class GradePass extends Pass {
  constructor() {
    super(); this.needsSwap = false; this.quad = new FullScreenQuad();
    const v = (x) => ({ value: x });
    this.mat = post({
      tScene: v(null), tBloom: v(null), tAO: v(null), tShafts: v(null), uTexel: v(new THREE.Vector2()), uSunUv: v(new THREE.Vector2()), uTint: v(new THREE.Vector3(1, 1, 1)),
      uShaftCol: v(new THREE.Vector3()), uGlowCol: v(new THREE.Vector3(0.9, 0.7, 0.3)), uExposure: v(1), uSaturation: v(1), uContrast: v(1), uVignette: v(0.3), uGrain: v(0.016), uTime: v(0), uAspect: v(1),
      uAOOn: v(0), uDamage: v(0), uGlow: v(0), uHeal: v(0), uFade: v(1), uWave: v(new THREE.Vector4(0.5, 0.5, 0, 0)),
    }, GRADE_FRAG);
    this.quad.material = this.mat; this.u = this.mat.uniforms;
  }
  setSize(w, h) { this.u.uTexel.value.set(1 / w, 1 / h); this.u.uAspect.value = w / h; }
  render(r, w, read) { this.u.tScene.value = read.texture; r.setRenderTarget(null); this.quad.render(r); }
}

/* ------------------------------------------------------------------ main */
const QUALITY = {
  low: { shadow: 1024, samples: 0, ao: false, shafts: false, bloomDiv: 2, maxPR: 1, aurora: 10, fxaa: true },
  medium: { shadow: 2048, samples: 2, ao: false, shafts: true, bloomDiv: 1, maxPR: 1.5, aurora: 16, fxaa: true },
  high: { shadow: 2048, samples: 4, ao: true, shafts: true, bloomDiv: 1, maxPR: 2, aurora: 26, fxaa: true },
};
const DEF_ENV = {
  sky: { top: '#2b5c9e', horizon: '#b9cbd8', bottom: '#4a4a44', sunColor: '#ffe2b8', sunSize: 1, clouds: 0.45, cloudColor: '#ffffff', stars: 0, aurora: 0 },
  sunDir: new THREE.Vector3(0.5, 0.6, 0.4), sunColor: '#ffe6c4', sunIntensity: 3, hemiSky: '#a9c4e6', hemiGround: '#54493a', hemiIntensity: 0.5, envIntensity: 0.6,
  fogColor: '#a9bccb', fogDensity: 0.005, exposure: 1, bloom: { strength: 0.3, radius: 0.6, threshold: 1 }, grade: { tint: '#ffffff', saturation: 1.05, contrast: 1.08, vignette: 0.35 },
};
const SHADOW_R = 45, SHADOW_BACK = 130, SHADOW_FAR = 280;

export function createRender(G) {
  const { renderer, scene, camera } = G;
  renderer.toneMapping = THREE.NoToneMapping; // done exactly once, in the grade shader
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  /* lights */
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.name = 'sun'; sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: SHADOW_FAR });
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.00006; sun.shadow.normalBias = 0.03;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
  scene.add(sun, sun.target, hemi); scene.fog = new THREE.FogExp2(0xaabbcc, 0.005);

  /* sky */
  const V3 = () => new THREE.Vector3(), C = () => new THREE.Color();
  const skyU = {
    tNoise: { value: skyNoise() }, uTop: { value: C() }, uHorizon: { value: C() }, uBottom: { value: C() }, uSunCol: { value: C() }, uSunDir: { value: V3() }, uCloudCol: { value: C() }, uFogCol: { value: C() }, uRidgeCol: { value: C() },
    uAuroraA: { value: C() }, uAuroraB: { value: C() }, uSunSize: { value: 1 }, uClouds: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uEnv: { value: 0 }, uRidge: { value: 1 }, uHaze: { value: 11 }, ...FOG,
  };
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyU, defines: { AURORA_STEPS: 26 }, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const skyGeo = new THREE.SphereGeometry(10, 24, 16);
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.name = 'sky'; sky.frustumCulled = false; sky.renderOrder = 1000; // after opaques: early-z hides most of it
  sky.raycast = () => {}; scene.add(sky);
  const envScene = new THREE.Scene(), envSky = new THREE.Mesh(skyGeo, skyMat); envSky.frustumCulled = false; envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

  /* post */
  const size = new THREE.Vector2(); renderer.getSize(size);
  let composer, scenePass, aoPass, bloomPass, shaftPass, gradePass, q = null, quality = '', env = DEF_ENV;
  scenePass = new ScenePass(scene, camera); aoPass = new AOPass(camera); bloomPass = new BloomPass(); shaftPass = new ShaftPass(); gradePass = new GradePass();
  const gu = gradePass.u;

  function buildComposer() {
    if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.dispose(); }
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(db.x, db.y, { type: THREE.HalfFloatType, samples: q.samples, depthTexture: new THREE.DepthTexture(db.x, db.y, THREE.UnsignedIntType) });
    composer = new EffectComposer(renderer, rt);
    composer._width = size.x; composer._height = size.y; composer._pixelRatio = renderer.getPixelRatio();
    // no pass swaps, so the second buffer is never bound and costs no GPU memory
    composer.passes = [scenePass, aoPass, bloomPass, shaftPass, gradePass];
    composer.setSize(size.x, size.y);
  }

  /* dynamic resolution */
  const dyn = { enabled: true, scale: 1, ema: 0, n: 0, last: 0, lastChange: 0, holdUp: 6000, lastUp: 0, slow: 0, before: 0, dud: 0, lock: 0 };
  const maxPR = () => Math.max(0.6, Math.min(window.devicePixelRatio || 1, q.maxPR));
  function applyPR() {
    const pr = Math.round(clamp(maxPR() * dyn.scale, 0.6, maxPR()) * 100) / 100;
    if (Math.abs(pr - renderer.getPixelRatio()) < 0.005 && composer?._pixelRatio === pr) return;
    renderer.setPixelRatio(pr); composer?.setPixelRatio(pr);
  }
  function dynamicRes(now) {
    let ft = now - dyn.last; dyn.last = now;
    if (!dyn.enabled || document.hidden || G.state === 'loading') { dyn.n = 0; dyn.slow = 0; return; }
    if (ft > 120) { if (++dyn.slow < 8) return; ft = 120; } else dyn.slow = 0; // tab switch, compile hitch
    dyn.ema = dyn.n ? dyn.ema + (ft - dyn.ema) * 0.06 : ft; dyn.n++;
    const since = now - dyn.lastChange;
    if (dyn.n < 45 && dyn.slow < 8 || since < 2000 || now < dyn.lock) return;
    const change = (s) => { dyn.scale = s; dyn.lastChange = now; dyn.n = 0; dyn.slow = 0; applyPR(); };
    const floor = 0.6 / maxPR();
    if (dyn.before && dyn.scale < 1) { // did the last reduction help? if not we are CPU bound: give the pixels back
      dyn.dud = dyn.ema > dyn.before * 0.95 ? dyn.dud + 1 : 0; dyn.before = 0;
      if (dyn.dud >= 2) { dyn.dud = 0; dyn.lock = now + 45000; change(Math.min(1, dyn.scale / 0.72)); return; }
    }
    if (dyn.ema > 20.5 && dyn.scale > floor + 0.01) {
      if (now - dyn.lastUp < 8000) dyn.holdUp = Math.min(dyn.holdUp * 2, 60000); // the last raise was too optimistic
      dyn.before = dyn.ema; change(Math.max(floor, dyn.scale * (dyn.ema > 30 ? 0.75 : 0.87)));
    } else if (dyn.ema < 17.4 && dyn.scale < 1 && since > dyn.holdUp) { dyn.lastUp = now; change(Math.min(1, dyn.scale * 1.12)); }
  }

  /* effects state */
  const fx = { damage: 0, glow: 0, heal: 0, waveT: 9, waveAmt: 0 }; const tmp = V3(), fwd = V3(), focus = V3(), bx = V3(), by = V3(), up = new THREE.Vector3(0, 1, 0), sunDir = V3();
  const col = C(); let time = 0, frame = 0; const shaftBase = V3(); let shaftAmt = 1;

  function followSun() {
    const p = G.player?.pos; camera.getWorldDirection(fwd);
    if (p) focus.copy(p); else focus.copy(camera.position).addScaledVector(fwd, 12);
    fwd.y = 0; if (fwd.lengthSq() > 1e-4) focus.addScaledVector(fwd.normalize(), 22);
    // snap in light space so shadow edges never crawl while moving
    bx.crossVectors(up, sunDir).normalize(); if (bx.lengthSq() < 0.5) bx.set(1, 0, 0); by.crossVectors(sunDir, bx).normalize();
    const texel = (SHADOW_R * 2) / sun.shadow.mapSize.x, x = Math.round(focus.dot(bx) / texel) * texel, y = Math.round(focus.dot(by) / texel) * texel, z = Math.round(focus.dot(sunDir));
    focus.set(0, 0, 0).addScaledVector(bx, x).addScaledVector(by, y).addScaledVector(sunDir, z);
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunDir, SHADOW_BACK);
  }
  function sunScreen() {
    camera.getWorldDirection(fwd); const f = fwd.dot(sunDir);
    shaftPass.active = shaftPass.enabled && f > 0.15 && shaftAmt > 0;
    if (!shaftPass.active) { gu.uShaftCol.value.set(0, 0, 0); return; }
    tmp.copy(camera.position).addScaledVector(sunDir, 100).project(camera); shaftPass.sun.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
    const off = Math.max(Math.abs(tmp.x), Math.abs(tmp.y)), k = clamp((f - 0.15) / 0.4) * clamp((2.1 - off) / 1.1);
    gu.uShaftCol.value.copy(shaftBase).multiplyScalar(k); if (k <= 0) shaftPass.active = false;
  }

  const render = {
    sun, hemi, sky, dynamicResolution: dyn, get composer() { return composer; }, get quality() { return quality; },

    /** Darkens the scene, but not the light it gives off: 0 normal .. 1 black. */
    dim(k) { gu.uExposure.value = env.exposure * (1 - k); },
    applyEnv(e) {
      env = { ...DEF_ENV, ...e, sky: { ...DEF_ENV.sky, ...e.sky }, bloom: { ...DEF_ENV.bloom, ...e.bloom }, grade: { ...DEF_ENV.grade, ...e.grade } };
      const s = env.sky;
      sunDir.copy(env.sunDir).normalize();
      sun.color.set(env.sunColor); sun.intensity = env.sunIntensity; hemi.color.set(env.hemiSky); hemi.groundColor.set(env.hemiGround); hemi.intensity = env.hemiIntensity;
      scene.fog.color.set(env.fogColor); scene.fog.density = env.fogDensity;
      const night = s.stars > 0.45, scat = env.fogScatter ?? (night ? 0.10 : 0.55);
      FOG.uFogSun.value.set([sunDir.x, sunDir.y, sunDir.z, scat]); col.set(s.sunColor); FOG.uFogSunCol.value.set([col.r, col.g, col.b, 7]);
      const hf = env.heightFog; FOG.uFogH.value.set(hf ? [hf.y, hf.density, hf.falloff ?? 0.12, hf.max ?? 0.85] : [0, 0, 0, 0]);
      skyU.uTop.value.set(s.top); skyU.uHorizon.value.set(s.horizon); skyU.uBottom.value.set(s.bottom); skyU.uSunCol.value.set(s.sunColor).multiplyScalar(s.glow ?? 1); skyU.uSunDir.value.copy(sunDir);
      skyU.uCloudCol.value.set(s.cloudColor); skyU.uFogCol.value.set(env.fogColor); skyU.uSunSize.value = s.sunSize; skyU.uClouds.value = s.clouds; skyU.uStars.value = s.stars; skyU.uAurora.value = s.aurora;
      skyU.uAuroraA.value.set(s.auroraColor ?? '#2dff9a'); skyU.uAuroraB.value.set(s.auroraColor2 ?? '#7a4dff');
      if (s.ridgeColor) skyU.uRidgeCol.value.set(s.ridgeColor); else skyU.uRidgeCol.value.set(env.fogColor).multiplyScalar(0.32);
      skyU.uRidge.value = s.ridges ?? 1; skyU.uHaze.value = s.haze ?? 11;
      // image based light from the same sky
      skyU.uEnv.value = 1; const next = pmrem.fromScene(envScene, 0.02, 0.1, 100); skyU.uEnv.value = 0;
      scene.environment = next.texture; scene.environmentIntensity = env.envIntensity; envRT?.dispose(); envRT = next;
      bloomPass.strength = env.bloom.strength; bloomPass.radius = env.bloom.radius; bloomPass.threshold = env.bloom.threshold; bloomPass.highPassUniforms.uExposure.value = env.exposure;
      gu.uExposure.value = env.exposure; col.set(env.grade.tint); gu.uTint.value.set(col.r, col.g, col.b); gu.uSaturation.value = env.grade.saturation; gu.uContrast.value = env.grade.contrast; gu.uVignette.value = env.grade.vignette;
      shaftAmt = env.shafts ?? (night ? 0.25 : 0.6); col.set(s.sunColor); shaftBase.set(col.r, col.g, col.b).multiplyScalar(shaftAmt);
      fx.damage = fx.glow = fx.heal = 0; fx.waveT = 9; frame = 0;
    },

    /** Compile every material with the exact state used in play (call behind the loading screen). */
    async compile() {
      renderer.setRenderTarget(composer.readBuffer);
      try { const p = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); await p; } finally { renderer.setRenderTarget(null); }
    },

    /** kinds: 'damage' | 'levelup' | 'heal' | 'shockwave'; optional world position centres the shockwave. */
    pulse(kind, amount = 1, pos) {
      if (kind === 'damage') fx.damage = Math.min(1, fx.damage + 0.35 + amount * 0.5);
      else if (kind === 'heal') fx.heal = Math.min(1, 0.6 * amount + 0.2);
      else if (kind === 'levelup' || kind === 'shockwave') {
        if (kind === 'levelup') fx.glow = Math.min(1.2, amount);
        fx.waveT = 0; fx.waveAmt = Math.min(1.5, amount * (kind === 'levelup' ? 0.7 : 1)); gu.uWave.value.x = gu.uWave.value.y = 0.5;
        if (pos) { tmp.copy(pos).project(camera); if (tmp.z < 1) { gu.uWave.value.x = tmp.x * 0.5 + 0.5; gu.uWave.value.y = tmp.y * 0.5 + 0.5; } }
      }
    },

    update(dt) {
      time += dt; const d = (r) => Math.exp(-r * dt);
      fx.damage *= d(2.6); fx.glow *= d(1.5); fx.heal *= d(2); if (fx.waveT < 1) fx.waveT += dt / 0.65;
      const hp = G.player && G.rpg?.stats?.maxHp ? G.player.hp / G.rpg.stats.maxHp : 1; // low-health heartbeat
      const danger = G.state === 'playing' && hp > 0 && hp < 0.28 ? (0.28 - hp) / 0.28 * (0.42 + 0.14 * Math.sin(time * 6)) : 0;
      gu.uDamage.value = Math.max(fx.damage < 0.004 ? 0 : fx.damage, danger); gu.uGlow.value = fx.glow < 0.004 ? 0 : fx.glow; gu.uHeal.value = fx.heal < 0.004 ? 0 : fx.heal;
      const w = Math.min(fx.waveT, 1); gu.uWave.value.z = 0.05 + (1 - (1 - w) * (1 - w)) * 1.1; gu.uWave.value.w = fx.waveAmt * (1 - w) * (1 - w);
      skyU.uTime.value = time; gu.uTime.value = time % 61;
    },

    draw() {
      dynamicRes(performance.now()); renderer.info.reset();
      camera.updateMatrixWorld(); followSun(); sunScreen();
      if (quality !== 'low' || frame % 2 === 0 || frame < 4) renderer.shadowMap.needsUpdate = true;
      frame++;
      gu.tBloom.value = bloomPass.texture; gu.tAO.value = aoPass.a.texture; gu.tShafts.value = shaftPass.texture;
      composer.render(0);
    },

    resize() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight); camera.aspect = w / h; camera.updateProjectionMatrix();
      size.set(w, h); renderer.setPixelRatio(clamp(maxPR() * dyn.scale, 0.6, maxPR())); renderer.setSize(w, h); composer._pixelRatio = renderer.getPixelRatio(); composer.setSize(w, h); dyn.n = 0;
    },

    setQuality(name) {
      if (!QUALITY[name]) name = 'high'; if (name === quality) return;
      const old = q; quality = name; q = QUALITY[name];
      if (sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      sun.shadow.normalBias = q.shadow < 2048 ? 0.06 : 0.03;
      aoPass.enabled = q.ao; shaftPass.enabled = q.shafts; gu.uAOOn.value = q.ao ? 1 : 0; bloomPass.div = q.bloomDiv;
      const m = gradePass.mat, D = {}; if (q.fxaa) D.FXAA = 1; if (q.shafts) D.SHAFTS = 1; if (name !== 'low') D.CA = 1; m.defines = D; m.needsUpdate = true;
      skyMat.defines.AURORA_STEPS = q.aurora; skyMat.needsUpdate = true;
      dyn.scale = 1; dyn.lock = 0; dyn.before = 0; dyn.dud = 0; dyn.holdUp = 6000; dyn.lastChange = performance.now(); dyn.n = 0; frame = 0;
      renderer.setPixelRatio(maxPR());
      if (!composer || old.samples !== q.samples) buildComposer(); else { composer._pixelRatio = renderer.getPixelRatio(); composer.setSize(size.x, size.y); }
    },
  };
  render.setQuality(G.settings?.quality || 'high');
  render.applyEnv(DEF_ENV);
  return render;
}
