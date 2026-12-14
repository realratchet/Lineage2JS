export enum EL2GameAction_T {
    LGA_SaintConsensusOpening,
    LGA_SaintConsensusOpened,
    LGA_SaintConsensusClosing,
    LGA_SaintConsensusClosed
}

export enum EL2ObjectType_T {
    EL2_NORMAL,
    EL2_DOOR,
    EL2_CHAIR
}

export enum EActorViewType_T {
    EAVT_None,
    EAVT_InSight,
    EAVT_InSighting,
    EAVT_OutSight,
    EAVT_OutSighting,
    EAVT_Spawning,
    EAVT_Deleting,
    EAVT_Hiding,
    EAVT_Showing,
    EAVT_Controller,
    EAVT_HighLight,
    EAVT_Despawning
}

export enum ENetRole_T {
    ROLE_None,
    ROLE_DumbProxy,
    ROLE_SimulatedProxy,
    ROLE_AutonomousProxy,
    ROLE_Authority
}

export enum EPhysics_T {
    PHYS_None,
    PHYS_Walking,
    PHYS_Falling,
    PHYS_Swimming,
    PHYS_Flying,
    PHYS_Rotating,
    PHYS_Projectile,
    PHYS_Interpolating,
    PHYS_MovingBrush,
    PHYS_Spider,
    PHYS_Trailer,
    PHYS_Ladder,
    PHYS_RootMotion,
    PHYS_Karma,
    PHYS_KarmaRagDoll,
    PHYS_MovingTrailer,
    PHYS_EffectTrailer,
    PHYS_NProjectile,
    PHYS_NMover,
    PHYS_L2Movement,
};

export enum EDrawType_T {
    DT_None,
    DT_Sprite,
    DT_Mesh,
    DT_Brush,
    DT_RopeSprite,
    DT_VerticalSprite,
    DT_Terraform,
    DT_SpriteAnimOnce,
    DT_StaticMesh,
    DT_DrawType,
    DT_Particle,
    DT_AntiPortal,
    DT_FluidSurface,
    DT_Sun,
    DT_MusicVolume,
    DT_Custom // need collision detection even without its mesh
};

export enum EDetailMode_T {
    DM_Low,
    DM_High,
    DM_SuperHigh
};

export enum EL2EventCmd_T {
    LEC_None,
    LEC_Show,
    LEC_Play
};

export enum ENetMode_T { NM_Standalone = 0, NM_DedicatedServer = 1, NM_ListenServer = 2, NM_Client = 3 };

export enum TagState_T {
    L2TAG_NONE,
    L2TAG_WAIT,
    L2TAG_BATTLE
}
