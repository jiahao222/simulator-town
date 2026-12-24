#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/Pawn.h"
#include "FjordGestureMath.h"
#include "FjordPawn.generated.h"

class UInstancedStaticMeshComponent;
class UCameraComponent;
class UPointLightComponent;
class UDirectionalLightComponent;
class UMaterialInstanceDynamic;
class UMotionControllerComponent;
class UWidgetComponent;
class STextBlock;
class UStaticMeshComponent;
class USkeletalMeshComponent;
class FJsonObject;

UCLASS()
class FJORDKIN_API AFjordGameMode final : public AGameModeBase
{
    GENERATED_BODY()
public:
    AFjordGameMode();
};

UCLASS()
class FJORDKIN_API AFjordPawn final : public APawn
{
    GENERATED_BODY()
public:
    AFjordPawn();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void SetupPlayerInputComponent(UInputComponent* IC) override;

private:
    struct FResident
    {
        USkeletalMeshComponent* Body=nullptr;
        UStaticMeshComponent* Item=nullptr;
        UStaticMeshComponent* Fill=nullptr;
        UStaticMeshComponent* Transfer=nullptr;
        FString Partner;
        float Duration=0.f,StridePhase=0.f;
        bool bTimed=false,bWaterGift=false;
        FVector Goal=FVector::ZeroVector;
        float Heading=180, Offset=0, DrawPhase=0, DrawTime=0;
        FString Clip, Prop, Name, Task, Model, Memory, Thought, Biography;
        double PoseTime=-1.;
        bool Blessed=false;
    };
    struct FOrder { FString Verb, Id; TArray<FVector2D> Path; };
    UPROPERTY() TObjectPtr<UCameraComponent> Eyes;
    UPROPERTY() TObjectPtr<UMotionControllerComponent> Aim;
    UPROPERTY() TObjectPtr<USceneComponent> Table;
    UPROPERTY() TObjectPtr<UWidgetComponent> Card;
    UPROPERTY() TMap<FString,TObjectPtr<UObject>> Assets;
    TMap<FString,FResident> People;
    TArray<FOrder> Orders;
    TSharedPtr<STextBlock> Status,LineOfDay,Activity,FeelingLine,LifeLine;
    FString ShownFeeling,ShownLife;
    UStaticMeshComponent* Spring=nullptr;
    UStaticMeshComponent* Reeds=nullptr;
    FString BaseUrl,Token,Selected,Hover,Note,News,LastText,Payload;
    FVector Anchor=FVector::ZeroVector;
    FVector FocusPoint=FVector::ZeroVector;
    FRotator Facing=FRotator::ZeroRotator;
    int32 Serial=1,Day=1,Power=0,WaterLevel=0;
    float TimeDebt=0,UntilSend=0,SimRate=1,Zoom=0.048f,Angle=0,InitialDelay=.25f;
    bool bInFlight=false,bPending=false,bHadOrder=false,bAnchored=false,bDesktop=true,bFailed=false;

    void Center();
    void PlaceScene();
    void AimAtPeople();
    void Paint();
    void Order(const FString& Verb,const FString& Id=FString(),const TArray<FVector2D>& Path=TArray<FVector2D>());
    void RequestFrame();
    void Apply(const TSharedPtr<FJsonObject>& Frame);
    void AddResident(FResident& Person,const FString& Model,const FVector& Pos);
    UObject* Asset(const FString& Folder,const FString& Name,UClass* Type);
    UStaticMeshComponent* Scenery(const FString& Name,FVector Spot,float Scale=1.f,float Yaw=0);
    // All scene-space points use the same local camp coordinates as the replay.
    using FPath = TArray<FVector2D>;
    UPROPERTY() TObjectPtr<UMotionControllerComponent> PalmL;
    UPROPERTY() TObjectPtr<UMotionControllerComponent> PalmR;
    UPROPERTY() TObjectPtr<USceneComponent> Wheel;
    UPROPERTY() TObjectPtr<UStaticMeshComponent> Globe;
    UPROPERTY() TArray<TObjectPtr<UInstancedStaticMeshComponent>> Lines;
    TArray<TArray<FTransform>> LinesThisFrame;
    TArray<TSharedPtr<STextBlock>> Labels,Details;
    TArray<FString> Captions;
    TMap<FString,UStaticMeshComponent*> Objects;
    TMap<FString,FVector> Rest;
    TMap<FString,FString> ObjectNames;
    TArray<FVector> Threats;
    UPROPERTY() TObjectPtr<UPointLightComponent> FireLight;
    UPROPERTY() TObjectPtr<UDirectionalLightComponent> Sunlight;
    UPROPERTY() TObjectPtr<UDirectionalLightComponent> Skylight;
    UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> Turf;
    TArray<FVector> Patches;
    bool bFire=true;
    double Noon=.85;
    FString EventLine,LastEvent;
    float EventLife=0;
    UStaticMeshComponent* Pine=nullptr;
    UStaticMeshComponent* Hearth=nullptr;
    FjordGesture::Grips Buttons;
    FVector BothStart=FVector::ZeroVector, PriorSpan=FVector::ZeroVector, PairAnchor=FVector::ZeroVector;
    FVector RayStart=FVector::ZeroVector, RayDir=FVector::ForwardVector, Landing=FVector::ZeroVector;
    FVector ThrowFrom=FVector::ZeroVector, ViewShift=FVector::ZeroVector;
    double BaseSpan=0,BaseZoom=0,Tilt=0;
    float HapticL=0,HapticR=0,ChargeAge=0,SpellAge=99,GripAge=0;
    int32 HoverSlot=-1,WheelPage=0,GodRank=1,GodCap=12;
    bool bWard=false;
    TSharedPtr<FJsonObject> MenuFrame;
    TArray<FString> MenuVerbs,MenuIds;
    enum class EModelPage : uint8 { Closed, Channels, Frequency, Groups, Events };
    EModelPage ModelPage=EModelPage::Closed;
    struct FModelPreference
    {
        FString Mode=TEXT("medium");
        FString Levels=FString::ChrN(32,TEXT('3'));
        bool bConfigured=false,bReported=false;
    };
    FModelPreference ModelPreferences[2];
    int32 ModelChannel=0,ModelGroup=0;
    void LoadModelSettings();
    void SetModelSettings(const FString& Mode,const FString& Levels);
    void ReadModelSettings(const TSharedPtr<FJsonObject>& Frame);
    bool ModelSlotEnabled(int32 Slot) const;
    void WheelCaption(int32 Slot,const FString& Title,const FString& Detail);
    void RefreshModelSettings();
    void ChooseModelSetting(int32 Slot);
    void RefreshWheel();
    bool bGlobe=false,bMenu=false,bHasPoint=false,bHeld=false,bCharge=false,bWait=false,bPreview=false;
    bool bBusy=false,bTalking=false,bShowOffer=false,bLinkLost=false;
    FString Holding,PowerMode,PlayFx,Tip;
    FVector GrabStart=FVector::ZeroVector;
    bool bHandVisible=false;
    FPath Trace,EffectPath;

    bool bTouchTest=false;
    int32 TouchFrame=0;
    bool Tracked(UMotionControllerComponent* Source) const;
    void TestTouch();
    void SetupHands();
    void HandStep(float Dt);
    void WorldMotion(float Dt);
    void ReadHands(const TSharedPtr<FJsonObject>& Frame);
    void GripAction(FjordGesture::Grips::Action Action);
    void GripDown(bool Left);
    void LDown(){GripDown(true);}
    void RDown(){GripDown(false);}
    void LUp(){GripAction(Buttons.Up(true));}
    void RUp(){GripAction(Buttons.Up(false));}
    void OpenWheel();
    void CloseWheel();
    void Choose(int32 Slot);
    void SelectRain(){Arm(TEXT("rain"));}
    void SelectBolt(){Arm(TEXT("bolt"));}
    void SelectRing(){Arm(TEXT("ring"));}
    void Arm(const FString& Kind);
    void Lift();
    void Drop();
    void TriggerUp();
    void CancelHand(bool Notify);
    void SwitchView();
    void ChangeTilt(float Delta);
    void Haptic(bool Left,float Amplitude,float Seconds=.06f);
    void Sprite(int32 Index,FVector At,double Size);
    void Edge(int32 Index,FVector A,FVector B,double Width=.09);
    void Halo(int32 Index,FVector P,double Radius,double Width=.095);
    void RenderMagic();
    void FlushLines();
    void AimAtMenu();
    void DrawPath();
    void Accept();
    void Back();
    void Talk();
    void Release();
    void Pick();

    void Next();
    void Water(){Order(TEXT("water"));}
    void Fuel(){Order(TEXT("fuel"));}
    void Tempo(){Order(TEXT("speed"));}
    void ChangeZoom(float Delta);
    void Orbit(float Delta);
};
