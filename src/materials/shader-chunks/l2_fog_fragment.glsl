#ifdef USE_FOG
    #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
        float fogFactor = clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 );
        #if defined(USE_ENHANCED_FOG) && defined(USE_LIT_ATTRIBUTES)
            if (vHazeDensity > 0.0 && terrainHaze > 0.0) {
                float depth = getHazeDepth(vFogDepth, fogNear, fogFar);
                float haze = 1.0 - exp(-vHazeDensity * depth);
                fogFactor = mix(fogFactor, haze, terrainHaze * smoothstep(0.35, 0.9, fogFactor));
            }
        #endif
    #endif

    #ifdef USE_MODULATED_FOG
        vec3 fogMixColor = vec3(127.0 / 255.0);
    #elif defined(USE_ADDITIVE_FOG)
        vec3 fogMixColor = vec3(0.0);
    #else
        vec3 fogMixColor = fogColor;
    #endif

    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogMixColor, fogFactor );
    #if defined(USE_ENHANCED_FOG) && !defined(FOG_EXP2)
        if (fogInfoTexel.x > 0.0) {
            vec4 mist = getFogInfo(vFogDepth / fogFar);
            #if defined(USE_MODULATED_FOG) || defined(USE_ADDITIVE_FOG)
                mist.rgb = fogMixColor;
            #endif
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mist.rgb, mist.a);
            fogFactor = mix(fogFactor, 1.0, mist.a);
        }
    #endif
    gl_FragColor.a = max(gl_FragColor.a, 0.0);
#endif
