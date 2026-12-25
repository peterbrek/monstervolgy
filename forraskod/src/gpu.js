import * as THREE from 'three';

// A Three.js beépített shadereinek gyorsítása. Az első anyag lefordítása előtt kell betölteni (a main.js legelején van importálva).
const C = THREE.ShaderChunk;
function patch(name, from, to) { from = from.replace(/\n{2,}/g, '\n'); /* a Three.js kiadott csomagjában nincsenek üres sorok */ if (!C[name].includes(from)) throw new Error('shader-részlet nem található: ' + name); C[name] = C[name].replace(from, to); }

// 1) Árnyék: valódi mélységtextúra hardveres összehasonlítással. Képpontonként 4 mintavétel az eddigi 16 helyett, ugyanolyan puha széllel,
//    és az árnyéktérkép szélén finoman elhalványul (nincs éles vonal a talajon).
patch('shadowmap_pars_fragment', 'uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];', 'uniform highp sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];');
patch('shadowmap_pars_fragment', '	float getShadow( sampler2D shadowMap,', `	float getShadow( highp sampler2DShadow shadowMap, vec2 size, float intensity, float bias, float radius, vec4 sc ) {
		vec3 p = sc.xyz / sc.w; p.z += bias;
		vec2 e = abs( p.xy - 0.5 ) * 2.0; float edge = max( e.x, e.y );
		if ( edge >= 1.0 || p.z > 1.0 ) return 1.0;
		vec2 uv = p.xy * size, base = floor( uv + 0.5 ), f = uv + 0.5 - base, tx = 1.0 / size;
		base = ( base - 0.5 ) * tx;
		vec2 w0 = 3.0 - 2.0 * f, w1 = 1.0 + 2.0 * f, o0 = ( ( 2.0 - f ) / w0 - 1.0 ) * tx, o1 = ( f / w1 + 1.0 ) * tx;
		float s = w0.x * w0.y * texture( shadowMap, vec3( base + o0, p.z ) );
		s += w1.x * w0.y * texture( shadowMap, vec3( base + vec2( o1.x, o0.y ), p.z ) );
		s += w0.x * w1.y * texture( shadowMap, vec3( base + vec2( o0.x, o1.y ), p.z ) );
		s += w1.x * w1.y * texture( shadowMap, vec3( base + o1, p.z ) );
		return mix( 1.0, s * 0.0625, intensity * ( 1.0 - smoothstep( 0.86, 1.0, edge ) ) );
	}

	float getShadow( sampler2D shadowMap,`);

// 2) A kikapcsolt lámpák (fényszóró, sziréna, szobai lámpa nappal) nem számolnak képpontonként
patch('lights_fragment_begin', `		pointLight = pointLights[ i ];
`, `		pointLight = pointLights[ i ];
		if ( pointLight.color.r + pointLight.color.g + pointLight.color.b > 0.0 ) {
`);
patch('lights_fragment_begin', `		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#pragma unroll_loop_end

#endif

#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )`, `		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}

	}
	#pragma unroll_loop_end

#endif

#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )`);
patch('lights_fragment_begin', `		spotLight = spotLights[ i ];
`, `		spotLight = spotLights[ i ];
		if ( spotLight.color.r + spotLight.color.g + spotLight.color.b > 0.0 ) {
`);
patch('lights_fragment_begin', `		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#pragma unroll_loop_end

#endif

#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`, `		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}

	}
	#pragma unroll_loop_end

#endif

#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`);

// A nap árnyéktérképe: a mélységtextúrát adja a shadereknek (a Three.js színes, becsomagolt mélysége helyett)
export function setShadowMap(renderer, light, size) {
  const S = light.shadow; if (S.map && S.map.width === size) return;
  if (S.map) { S.map.depthTexture.dispose(); S.map.dispose(); }
  S.mapSize.set(size, size);
  const rt = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const d = rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  renderer.initRenderTarget(rt);
  Object.defineProperty(rt, 'texture', { configurable: true, get: () => d, set: () => {} });
  S.map = rt;
}

// Csak árnyékot vető, a képen nem látszó hálók: az 1-es rétegen vannak, a kamera csak az árnyékmenet idejére látja őket
export const SHADOW_LAYER = 1;
export function enableShadowLayer(renderer) {
  const sm = renderer.shadowMap, orig = sm.render;
  sm.render = function (lights, scene, camera) { camera.layers.enable(SHADOW_LAYER); orig.call(sm, lights, scene, camera); camera.layers.disable(SHADOW_LAYER); };
}
