import {
	BackSide,
	Color,
	ShaderMaterial,
	Vector4,
	UniformsLib,
	UniformsUtils
} from 'three';

/**
 * Reference: https://en.wikipedia.org/wiki/Cel_shading
 *
 * API
 *
 * 1. Traditional
 *
 * const effect = new OutlineEffect( renderer );
 *
 * function render() {
 *
 * 	effect.render( scene, camera );
 *
 * }
 *
 * 2. VR compatible
 *
 * const effect = new OutlineEffect( renderer );
 * let renderingOutline = false;
 *
 * scene.onAfterRender = function () {
 *
 * 	if ( renderingOutline ) return;
 *
 * 	renderingOutline = true;
 *
 * 	effect.renderOutline( scene, camera );
 *
 * 	renderingOutline = false;
 *
 * };
 *
 * function render() {
 *
 * 	renderer.render( scene, camera );
 *
 * }
 *
 * // How to set default outline parameters
 * new OutlineEffect( renderer, {
 * 	defaultThickness: 0.01,
 * 	defaultColor: [ 0, 0, 0 ],
 * 	defaultAlpha: 0.8,
 * 	defaultKeepAlive: true // keeps outline material in cache even if material is removed from scene
 * } );
 *
 * // How to set outline parameters for each material
 * material.userData.outlineParameters = {
 * 	thickness: 0.01,
 * 	color: [ 0, 0, 0 ],
 * 	alpha: 0.8,
 * 	visible: true,
 * 	keepAlive: true
 * };
 */

class OutlineEffect {

	constructor( renderer, parameters = {} ) {

		this.enabled = true;

		const defaultThickness = parameters.defaultThickness !== undefined ? parameters.defaultThickness : 0.003;
		const defaultColor = new Color().fromArray( parameters.defaultColor !== undefined ? parameters.defaultColor : [ 0, 0, 0 ] );
		const defaultAlpha = parameters.defaultAlpha !== undefined ? parameters.defaultAlpha : 1.0;
		const defaultKeepAlive = parameters.defaultKeepAlive !== undefined ? parameters.defaultKeepAlive : false;

		// object.material.uuid -> outlineMaterial or
		// object.material[ n ].uuid -> outlineMaterial
		// save at the outline material creation and release
		// if it's unused removeThresholdCount frames
		// unless keepAlive is true.
		const cache = {};

		const removeThresholdCount = 60;

		// outlineMaterial.uuid -> object.material or
		// outlineMaterial.uuid -> object.material[ n ]
		// save before render and release after render.
		const originalMaterials = {};

		// object.uuid -> originalOnBeforeRender
		// save before render and release after render.
		const originalOnBeforeRenders = {};

		//this.cache = cache;  // for debug

		const OUTLINE_FOCAL_KEYS = [
			[ 0.0, 5.0, -0.116667, -0.116667 ],
			[ 30.0, 1.5, -0.032898, -0.032898 ],
			[ 50.0, 0.9, -0.019001, -0.019001 ],
			[ 90.0, 0.5, -0.00587, -0.00587 ],
			[ 150.0, 0.3, -0.001877, -0.001877 ],
			[ 300.0, 0.15, -0.000586, -0.000586 ],
			[ 500.0, 0.095, -0.00015, -0.00015 ],
			[ 1000.0, 0.045, 0.0, 0.0 ]
		];

		function evalOutlineFocalScale( focalMm ) {

			const f = Number.isFinite( focalMm ) ? focalMm : 0.0;
			if ( f <= OUTLINE_FOCAL_KEYS[ 0 ][ 0 ] ) return OUTLINE_FOCAL_KEYS[ 0 ][ 1 ];
			const last = OUTLINE_FOCAL_KEYS[ OUTLINE_FOCAL_KEYS.length - 1 ];
			if ( f >= last[ 0 ] ) return last[ 1 ];
			for ( let i = 0; i < OUTLINE_FOCAL_KEYS.length - 1; i ++ ) {

				const a = OUTLINE_FOCAL_KEYS[ i ];
				const b = OUTLINE_FOCAL_KEYS[ i + 1 ];
				if ( f >= a[ 0 ] && f <= b[ 0 ] ) {

					const dt = b[ 0 ] - a[ 0 ];
					const u = ( f - a[ 0 ] ) / dt;
					const u2 = u * u;
					const u3 = u2 * u;
					return ( 2 * u3 - 3 * u2 + 1 ) * a[ 1 ]
						+ ( u3 - 2 * u2 + u ) * dt * a[ 3 ]
						+ ( - 2 * u3 + 3 * u2 ) * b[ 1 ]
						+ ( u3 - u2 ) * dt * b[ 2 ];

				}

			}
			return last[ 1 ];

		}

		const uniformsOutline = {
			outlineThickness: { value: defaultThickness },
			outlineColor: { value: defaultColor },
			outlineAlpha: { value: defaultAlpha },
			gakumasVertexColorEnabled: { value: 0.0 },
			gakumasOutlineUseTangent: { value: 0.0 },
			gakumasOutlineParam: { value: new Vector4( 0.05, 5.0, 0.011111111, 0.45 ) },
			gakumasOutlineLightColor: { value: new Color( 1, 1, 1 ) }
		};

		const vertexShader = `
#include <common>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
uniform float outlineThickness;
uniform float gakumasVertexColorEnabled;
uniform float gakumasOutlineUseTangent;
uniform vec4 gakumasOutlineParam;
attribute vec4 gakumasVertexColor;
attribute vec4 tangent;
varying vec4 gakumasOutlineColor;
void main() {
    vec4 highBits = floor( gakumasVertexColor * 15.9375 + 0.03125 );
    vec4 lowBits = clamp( gakumasVertexColor * 255.0 - highBits * 16.0, 0.0, 15.0 );
    gakumasOutlineColor = vec4( highBits.x, lowBits.x, highBits.y, lowBits.w ) / 15.0;
    #include <uv_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <displacementmap_vertex>
    #include <project_vertex>
    vec3 gkOutlineNormal = objectNormal;
    float gkTanLen = 1.0;
    if ( gakumasOutlineUseTangent > 0.5 ) {
        float rawTanLen = length( tangent.xyz );
        gkTanLen = rawTanLen;
        vec3 tanDir = tangent.xyz;
        #ifdef USE_SKINNING
            mat4 gkSkinMat = mat4( 0.0 );
            gkSkinMat += skinWeight.x * boneMatX;
            gkSkinMat += skinWeight.y * boneMatY;
            gkSkinMat += skinWeight.z * boneMatZ;
            gkSkinMat += skinWeight.w * boneMatW;
            vec3 skinnedTan = mat3( gkSkinMat ) * tangent.xyz;
            float skinnedTanLen = length( skinnedTan );
            tanDir = skinnedTanLen > 0.000001 ? skinnedTan * ( rawTanLen / skinnedTanLen ) : tangent.xyz;
        #endif
        gkOutlineNormal = tanDir;
    }
    if ( gakumasVertexColorEnabled > 0.5 ) {
        // Convert world-space view distance back to meters so _OutlineParam matches Unity's scale.
        float gkModelScale = max( length( modelMatrix[ 0 ].xyz ), 0.0001 );
        float distanceFactor = min( ( length( mvPosition.xyz ) / gkModelScale ) * gakumasOutlineParam.z * gakumasOutlineParam.w, 1.0 );
        float width = mix( gakumasOutlineParam.x, gakumasOutlineParam.y, distanceFactor );
        width *= 0.01 * ( lowBits.z / 15.0 ) * gkModelScale * ( max( outlineThickness, 0.0 ) / 0.004 );
        vec3 viewRaw = normalMatrix * gkOutlineNormal;
        float viewLen = length( viewRaw );
        vec3 viewDir = ( gakumasOutlineUseTangent > 0.5 && gkTanLen > 0.000001 && viewLen > 0.000001 )
            ? viewRaw * ( gkTanLen / viewLen )
            : ( viewLen > 0.000001 ? viewRaw / viewLen : vec3( 0.0 ) );
        if ( gakumasOutlineUseTangent > 0.5 && gkTanLen <= 0.000001 ) viewDir = vec3( 0.0 );
        gl_Position = projectionMatrix * vec4( mvPosition.xyz + width * viewDir, 1.0 );
        gl_Position.z += highBits.z / 15.0 * 0.0001333333494;
    } else {
        vec4 innerPosition = projectionMatrix * modelViewMatrix * vec4( transformed - objectNormal, 1.0 );
        vec4 direction = gl_Position - innerPosition;
        gl_Position += direction / max( length( direction ), 0.000001 ) * outlineThickness * gl_Position.w;
    }
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
    #include <fog_vertex>
}
`;

		const fragmentShader = [

			'#include <common>',
			'#include <fog_pars_fragment>',
			'#include <logdepthbuf_pars_fragment>',
			'#include <clipping_planes_pars_fragment>',

			'uniform vec3 outlineColor;',
			'uniform float outlineAlpha;',
			'uniform float gakumasVertexColorEnabled;',
			'uniform vec3 gakumasOutlineLightColor;',
			'varying vec4 gakumasOutlineColor;',

			'void main() {',

			'	#include <clipping_planes_fragment>',
			'	#include <logdepthbuf_fragment>',

			'	vec3 gkOutRgb = mix( outlineColor, clamp( gakumasOutlineColor.rgb * gakumasOutlineLightColor, vec3( 0.0 ), vec3( 1000.0 ) ), gakumasVertexColorEnabled );',
			'	gl_FragColor = vec4( gkOutRgb, mix( outlineAlpha, 1.0, gakumasVertexColorEnabled ) );',

			'	#include <tonemapping_fragment>',
			'	#include <encodings_fragment>',
			'	#include <fog_fragment>',
			'	#include <premultiplied_alpha_fragment>',

			'}'

		].join( '\n' );

		function createMaterial() {

			return new ShaderMaterial( {
				type: 'OutlineEffect',
				uniforms: UniformsUtils.merge( [
					UniformsLib[ 'fog' ],
					UniformsLib[ 'displacementmap' ],
					uniformsOutline
				] ),
				vertexShader: vertexShader,
				fragmentShader: fragmentShader,
				side: BackSide,
				defaultAttributeValues: { color: [ 1, 1, 1 ], uv: [ 0, 0 ], uv1: [ 0, 0 ], tangent: [ 0, 0, 0, 1 ], gakumasVertexColor: [ 0, 0, 0, 0 ] }
			} );

		}

		function getOutlineMaterialFromCache( originalMaterial ) {

			let data = cache[ originalMaterial.uuid ];

			if ( data === undefined ) {

				data = {
					material: createMaterial(),
					used: true,
					keepAlive: defaultKeepAlive,
					count: 0
				};

				cache[ originalMaterial.uuid ] = data;

			}

			data.used = true;

			return data.material;

		}

		function getOutlineMaterial( originalMaterial ) {

			const outlineMaterial = getOutlineMaterialFromCache( originalMaterial );

			originalMaterials[ outlineMaterial.uuid ] = originalMaterial;

			updateOutlineMaterial( outlineMaterial, originalMaterial );

			return outlineMaterial;

		}

		function isCompatible( object ) {

			const geometry = object.geometry;
			const hasNormals = ( geometry !== undefined ) && ( geometry.attributes.normal !== undefined );

			return ( object.isMesh === true && object.material !== undefined && hasNormals === true );

		}

		function setOutlineMaterial( object ) {

			if ( isCompatible( object ) === false ) return;

			if ( Array.isArray( object.material ) ) {

				for ( let i = 0, il = object.material.length; i < il; i ++ ) {

					object.material[ i ] = getOutlineMaterial( object.material[ i ] );

				}

			} else {

				object.material = getOutlineMaterial( object.material );

			}

			originalOnBeforeRenders[ object.uuid ] = object.onBeforeRender;
			object.onBeforeRender = onBeforeRender;

		}

		function restoreOriginalMaterial( object ) {

			if ( isCompatible( object ) === false ) return;

			if ( Array.isArray( object.material ) ) {

				for ( let i = 0, il = object.material.length; i < il; i ++ ) {

					object.material[ i ] = originalMaterials[ object.material[ i ].uuid ];

				}

			} else {

				object.material = originalMaterials[ object.material.uuid ];

			}

			object.onBeforeRender = originalOnBeforeRenders[ object.uuid ];

		}

		function onBeforeRender( renderer, scene, camera, geometry, material ) {

			const originalMaterial = originalMaterials[ material.uuid ];

			// just in case
			if ( originalMaterial === undefined ) return;

			updateUniforms( material, originalMaterial, camera );

		}

		function updateUniforms( material, originalMaterial, camera ) {

			const outlineParameters = originalMaterial.userData.outlineParameters;
			const useGkVC = originalMaterial.userData.gakumasVertexColorEnabled ? 1.0 : 0.0;
			material.uniforms.gakumasVertexColorEnabled.value = useGkVC;
			material.uniforms.gakumasOutlineUseTangent.value = originalMaterial.userData.gakumasOutlineUseTangent ? 1.0 : 0.0;
			if ( camera?.projectionMatrix?.elements ) {
				// proj[5] = 1/tan(fovY/2); focalLength = 24 / (2 * tan(fovY/2)) = 12 * proj[5] (35mm vertical sensor = 24mm).
				const focalMm = 12.0 * Math.abs( camera.projectionMatrix.elements[ 5 ] || 1.0 );
				material.uniforms.gakumasOutlineParam.value.set( 0.05, 5.0, 1.0 / 90.0, evalOutlineFocalScale( focalMm ) );
			}
			const gkU = originalMaterial.userData.gakumasUniforms;
			if ( gkU?.gkLightColor?.value ) {
				const s = gkU.gkLightStrength ? gkU.gkLightStrength.value : 1.0;
				material.uniforms.gakumasOutlineLightColor.value.copy( gkU.gkLightColor.value ).multiplyScalar( s );
			} else {
				material.uniforms.gakumasOutlineLightColor.value.setRGB( 1, 1, 1 );
			}

			material.uniforms.outlineAlpha.value = originalMaterial.opacity;

			if ( outlineParameters !== undefined ) {

				if ( outlineParameters.thickness !== undefined ) material.uniforms.outlineThickness.value = outlineParameters.thickness;
				if ( outlineParameters.color !== undefined ) material.uniforms.outlineColor.value.fromArray( outlineParameters.color );
				if ( outlineParameters.alpha !== undefined ) material.uniforms.outlineAlpha.value = outlineParameters.alpha;

			}

			if ( originalMaterial.displacementMap ) {

				material.uniforms.displacementMap.value = originalMaterial.displacementMap;
				material.uniforms.displacementScale.value = originalMaterial.displacementScale;
				material.uniforms.displacementBias.value = originalMaterial.displacementBias;

			}

		}

		function updateOutlineMaterial( material, originalMaterial ) {

			if ( material.name === 'invisible' ) return;

			const outlineParameters = originalMaterial.userData.outlineParameters;

			material.fog = originalMaterial.fog;
			material.toneMapped = originalMaterial.toneMapped;
			material.premultipliedAlpha = originalMaterial.premultipliedAlpha;
			material.displacementMap = originalMaterial.displacementMap;

			if ( outlineParameters !== undefined ) {

				if ( originalMaterial.visible === false ) {

					material.visible = false;

				} else {

					material.visible = ( outlineParameters.visible !== undefined ) ? outlineParameters.visible : true;

				}

				material.transparent = originalMaterial.userData.gakumasVertexColorEnabled
					? false
					: ( outlineParameters.alpha !== undefined && outlineParameters.alpha < 1.0 ) ? true : originalMaterial.transparent;

				if ( outlineParameters.keepAlive !== undefined ) cache[ originalMaterial.uuid ].keepAlive = outlineParameters.keepAlive;

			} else {

				material.transparent = originalMaterial.transparent;
				material.visible = originalMaterial.visible;

			}

            if ( originalMaterial.userData.gakumasAlphaLayer === true || originalMaterial.userData.gakumasOutlineAlphaExcluded === true || originalMaterial.userData.gakumasOutlineExcluded === true ) material.visible = false;

			material.stencilWrite = originalMaterial.stencilWrite === true;
			material.stencilFunc = originalMaterial.stencilFunc;
			material.stencilRef = originalMaterial.stencilRef;
			material.stencilFuncMask = originalMaterial.stencilFuncMask;
			material.stencilWriteMask = originalMaterial.stencilWriteMask;
			material.stencilFail = originalMaterial.stencilFail;
			material.stencilZFail = originalMaterial.stencilZFail;
			material.stencilZPass = originalMaterial.stencilZPass;

			if ( originalMaterial.wireframe === true || originalMaterial.depthTest === false ) material.visible = false;

			if ( originalMaterial.clippingPlanes ) {

				material.clipping = true;

				material.clippingPlanes = originalMaterial.clippingPlanes;
				material.clipIntersection = originalMaterial.clipIntersection;
				material.clipShadows = originalMaterial.clipShadows;

			}

			material.version = originalMaterial.version; // update outline material if necessary

		}

		function cleanupCache() {

			let keys;

			// clear originialMaterials
			keys = Object.keys( originalMaterials );

			for ( let i = 0, il = keys.length; i < il; i ++ ) {

				originalMaterials[ keys[ i ] ] = undefined;

			}

			// clear originalOnBeforeRenders
			keys = Object.keys( originalOnBeforeRenders );

			for ( let i = 0, il = keys.length; i < il; i ++ ) {

				originalOnBeforeRenders[ keys[ i ] ] = undefined;

			}

			// remove unused outlineMaterial from cache
			keys = Object.keys( cache );

			for ( let i = 0, il = keys.length; i < il; i ++ ) {

				const key = keys[ i ];

				if ( cache[ key ].used === false ) {

					cache[ key ].count ++;

					if ( cache[ key ].keepAlive === false && cache[ key ].count > removeThresholdCount ) {

						delete cache[ key ];

					}

				} else {

					cache[ key ].used = false;
					cache[ key ].count = 0;

				}

			}

		}

		this.render = function ( scene, camera ) {

			if ( this.enabled === false ) {

				renderer.render( scene, camera );
				return;

			}

			const currentAutoClear = renderer.autoClear;
			renderer.autoClear = this.autoClear;

			renderer.render( scene, camera );

			renderer.autoClear = currentAutoClear;

			this.renderOutline( scene, camera );

		};

		this.renderOutline = function ( scene, camera ) {

			const currentAutoClear = renderer.autoClear;
			const currentSceneAutoUpdate = scene.matrixWorldAutoUpdate;
			const currentSceneBackground = scene.background;
			const currentShadowMapEnabled = renderer.shadowMap.enabled;

			scene.matrixWorldAutoUpdate = false;
			scene.background = null;
			renderer.autoClear = false;
			renderer.shadowMap.enabled = false;

			scene.traverse( setOutlineMaterial );

			renderer.render( scene, camera );

			scene.traverse( restoreOriginalMaterial );

			cleanupCache();

			scene.matrixWorldAutoUpdate = currentSceneAutoUpdate;
			scene.background = currentSceneBackground;
			renderer.autoClear = currentAutoClear;
			renderer.shadowMap.enabled = currentShadowMapEnabled;

		};

		/*
		 * See #9918
		 *
		 * The following property copies and wrapper methods enable
		 * OutlineEffect to be called from other *Effect, like
		 *
		 * effect = new StereoEffect( new OutlineEffect( renderer ) );
		 *
		 * function render () {
		 *
	 	 * 	effect.render( scene, camera );
		 *
		 * }
		 */
		this.autoClear = renderer.autoClear;
		this.domElement = renderer.domElement;
		this.shadowMap = renderer.shadowMap;

		this.clear = function ( color, depth, stencil ) {

			renderer.clear( color, depth, stencil );

		};

		this.getPixelRatio = function () {

			return renderer.getPixelRatio();

		};

		this.setPixelRatio = function ( value ) {

			renderer.setPixelRatio( value );

		};

		this.getSize = function ( target ) {

			return renderer.getSize( target );

		};

		this.setSize = function ( width, height, updateStyle ) {

			renderer.setSize( width, height, updateStyle );

		};

		this.setViewport = function ( x, y, width, height ) {

			renderer.setViewport( x, y, width, height );

		};

		this.setScissor = function ( x, y, width, height ) {

			renderer.setScissor( x, y, width, height );

		};

		this.setScissorTest = function ( boolean ) {

			renderer.setScissorTest( boolean );

		};

		this.setRenderTarget = function ( renderTarget ) {

			renderer.setRenderTarget( renderTarget );

		};

	}

}

export { OutlineEffect };
