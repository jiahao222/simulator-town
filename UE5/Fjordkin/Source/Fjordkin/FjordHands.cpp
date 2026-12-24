#include "FjordPawn.h"

#include "Camera/CameraComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WidgetComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "MotionControllerComponent.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Text/STextBlock.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/SBoxPanel.h"

namespace
{
    constexpr int Amber=0, Aqua=1, Violet=2, Ember=3;
    const FLinearColor Colors[]={{3.6f,1.62f,.32f},{.22f,2.37f,3.25f},{1.83f,1.12f,4.25f},{4.7f,.58f,.21f}};
    FVector ReadPosition(const TSharedPtr<FJsonObject>& O)
    {
        return FVector(O->GetNumberField(TEXT("x")),O->GetNumberField(TEXT("y")),0);
    }
    FVector WheelPos(int32 I)
    {
        const double A=I*UE_DOUBLE_PI/4.;
        return FVector(.87,-11.22*FMath::Sin(A),11.22*FMath::Cos(A));
    }
    int32 Hue(const FString& Kind)
    {
        return (Kind==TEXT("rain")||Kind==TEXT("gale")||Kind==TEXT("ward"))?Aqua:Kind==TEXT("bolt")?Violet:Kind==TEXT("kindle")?Ember:Amber;
    }
}
void AFjordPawn::SetupHands()
{
    auto* Plate=Scenery(TEXT("oak"),FVector::ZeroVector);
    Plate->AttachToComponent(Wheel,FAttachmentTransformRules::SnapToTargetIncludingScale);
    Plate->SetRelativeRotation(FRotator(-90,0,0));
    Plate->SetCastShadow(false);
    for(int32 I=0;I<=8;I++)
    {
        auto* Text=NewObject<UWidgetComponent>(this);
        AddInstanceComponent(Text);
        Text->SetupAttachment(Wheel);
        Text->SetWidgetSpace(EWidgetSpace::World);
        Text->SetDrawSize(I==8?FVector2D(480,288):FVector2D(340,168));
        Text->SetRelativeScale3D(FVector(.022));
        Text->SetRelativeLocation(I==8?FVector(.87,0,0):WheelPos(I));
        Text->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Text->SetCastShadow(false);
        Text->SetTwoSided(true);
        Text->SetBlendMode(EWidgetBlendMode::Transparent);
        Text->RegisterComponent();
        TSharedPtr<STextBlock> Label,Detail;
        Text->SetSlateWidget(SNew(SBox).VAlign(VAlign_Center)
            [
                SNew(SVerticalBox)
                +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)
                [
                    SAssignNew(Label,STextBlock)
                    .ShadowOffset(FVector2D(2,4))
                    .ShadowColorAndOpacity(FLinearColor::Black)
                    .ColorAndOpacity(FLinearColor(1,.84f,.57f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Bold",I==8?51:60))
                ]
                +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)
                [
                    SAssignNew(Detail,STextBlock)
                    .ShadowOffset(FVector2D(1,3))
                    .ShadowColorAndOpacity(FLinearColor::Black)
                    .ColorAndOpacity(FLinearColor(.63f,.77f,.78f))
                    .Justification(ETextJustify::Center)
                    .Font(FCoreStyle::GetDefaultFontStyle("Regular",I==8?35:42))
                ]
            ]);
        Labels.Add(Label);Details.Add(Detail);Captions.Add(TEXT(""));
    }
    Wheel->SetHiddenInGame(true,true);
    Globe=Scenery(TEXT("world"),FVector::ZeroVector);
    Globe->AttachToComponent(GetRootComponent(),FAttachmentTransformRules::SnapToTargetIncludingScale);
    Globe->SetHiddenInGame(true);
    Hearth=Scenery(TEXT("hearth"),FVector(-52,52,0));
    Pine=Scenery(TEXT("spruce"),FVector(-347,715,0),.48f);
    Objects.Add(TEXT("wood"),Scenery(TEXT("bundle"),FVector::ZeroVector,1.6f));
    Objects.Add(TEXT("berries"),Scenery(TEXT("basket"),FVector::ZeroVector,1.4f));
    for(auto& P:Objects)P.Value->SetVisibility(false);
    LinesThisFrame.SetNum(4);
    for(int32 K=0;K<4;K++)
    {
        auto* L=NewObject<UInstancedStaticMeshComponent>(this);
        AddInstanceComponent(L);
        L->SetupAttachment(GetRootComponent());
        L->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        L->SetCanEverAffectNavigation(false);
        L->SetCastShadow(false);
        L->SetStaticMesh(Cast<UStaticMesh>(Asset(TEXT("Camp"),TEXT("SM_glint"),UStaticMesh::StaticClass())));
        L->RegisterComponent();
        if(auto* Mat=L->CreateDynamicMaterialInstance(0))Mat->SetVectorParameterValue(TEXT("Tint"),Colors[K]);
        Lines.Add(L);
        LinesThisFrame[K].Reserve(160);
    }
}
void AFjordPawn::Haptic(bool Left,float Amplitude,float Seconds)
{
    if(bDesktop||bTouchTest)return;
    if(auto* PC=Cast<APlayerController>(GetController()))
        PC->SetHapticsByValue(Amplitude>0.f?.64f:0.f,FMath::Clamp(Amplitude,0.f,.82f),Left?EControllerHand::Left:EControllerHand::Right);
    (Left?HapticL:HapticR)=Amplitude>0?Seconds:0;
}
void AFjordPawn::EndPlay(const EEndPlayReason::Type Reason)
{
    Haptic(true,0);Haptic(false,0);
    Super::EndPlay(Reason);
}
void AFjordPawn::ReadHands(const TSharedPtr<FJsonObject>& Frame)
{
    const auto& H=Frame->GetObjectField(TEXT("hands"));
    bBusy=Frame->GetBoolField(TEXT("busy"));
    bShowOffer=H->GetBoolField(TEXT("offer"));
    Pine->SetVisibility(H->GetObjectField(TEXT("tree"))->GetBoolField(TEXT("standing")));
    Threats.Reset();
    for(const auto& V:H->GetArrayField(TEXT("hostiles"))) Threats.Add(ReadPosition(V->AsObject()));
    MenuFrame=Frame;
    if(bMenu)RefreshWheel();
    const auto& Divinity=H->GetObjectField(TEXT("divinity"));
    GodRank=static_cast<int32>(Divinity->GetNumberField(TEXT("rank")));
    GodCap=static_cast<int32>(Divinity->GetNumberField(TEXT("capacity")));
    bWard=Divinity->GetObjectField(TEXT("powers"))->GetObjectField(TEXT("ward"))->GetNumberField(TEXT("seconds"))>0.;
    const auto& Climate=H->GetObjectField(TEXT("climate"));
    bFire=Climate->GetNumberField(TEXT("fire"))>0;
    const double Phase=Climate->GetNumberField(TEXT("daylight"));
    Noon=.5+.5*FMath::Cos((Phase-.5)*2*UE_DOUBLE_PI);
    if(Sunlight)
    {
        Sunlight->SetIntensity(static_cast<float>(1.77+2.49*Noon));
        Sunlight->SetLightColor(FMath::Lerp(FLinearColor(.44f,.62f,1.f),FLinearColor(.98f,.88f,.72f),static_cast<float>(Noon)));
    }
    if(Skylight)Skylight->SetIntensity(.97f);
    const FString Fresh=Climate->GetStringField(TEXT("news"));
    if(LastEvent!=Fresh){LastEvent=Fresh;EventLine=Fresh;EventLife=3.8f;}
    Patches.Reset();
    for(const auto& V:Climate->GetArrayField(TEXT("pools")))
    {
        const auto& Patch=V->AsObject();
        FVector D=ReadPosition(Patch);
        D.Z=Patch->GetNumberField(TEXT("radius"))*FMath::Sqrt(Patch->GetNumberField(TEXT("amount")));
        Patches.Add(D);
    }
    ObjectNames.Reset();Rest.Reset();
    ObjectNames.Add(TEXT("spring"),TEXT("石泉 · 捧水"));
    for(const auto& V:H->GetArrayField(TEXT("items")))
    {
        const auto& It=V->AsObject();
        const FString Id=It->GetStringField(TEXT("id"));
        if(!Objects.Contains(Id))continue;
        ObjectNames.Add(Id,It->GetStringField(TEXT("name")));
        Rest.Add(Id,ReadPosition(It)+FVector(0,0,Id==TEXT("wood")?29.:2.));
    }
    for(const auto& P:Objects)
    {
        P.Value->SetVisibility(Rest.Contains(P.Key));
        if(Rest.Contains(P.Key)&&Holding!=P.Key)P.Value->SetRelativeLocation(Rest[P.Key]);
    }
    const FString Feedback=Frame->GetStringField(TEXT("feedback"));
    const bool WasPreview=bPreview;
    bPreview=Frame->GetBoolField(TEXT("aiming"));
    if(WasPreview&&!bPreview){Trace.Reset();PowerMode.Reset();}
    if(bTouchTest&&!Feedback.IsEmpty())
        UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH %s %s"),*Feedback,*Frame->GetStringField(TEXT("message")));
    if(Feedback==TEXT("reject"))
    {
        Haptic(false,.28f,.12f);
        if(bHeld){Holding.Reset();bHeld=false;Buttons.Cancel();}
    }
    if(Feedback==TEXT("ready")||Feedback==TEXT("lift"))Haptic(false,.36f);
    if(Feedback==TEXT("done"))Haptic(false,.55f,.095f);
    if(bHeld&&Frame->GetStringField(TEXT("held"))==Holding)bHandVisible=true;
    if(bHandVisible&&bHeld&&Frame->GetStringField(TEXT("held")).IsEmpty())
    {
        bHeld=false;Holding.Reset();Buttons.Cancel();bHandVisible=false;
    }
    const TSharedPtr<FJsonObject>* Fx=nullptr;
    if(Frame->TryGetObjectField(TEXT("effect"),Fx)&&Fx&&Fx->IsValid())
    {
        PlayFx=(*Fx)->GetStringField(TEXT("kind"));
        SpellAge=0;EffectPath.Reset();
        for(const auto& P:(*Fx)->GetArrayField(TEXT("path")))
        {
            const auto& XY=P->AsArray();
            if(XY.Num()==2)EffectPath.Add(FVector2D(XY[0]->AsNumber(),XY[1]->AsNumber()));
        }
        if(PlayFx==TEXT("grace")||PlayFx==TEXT("drop")||PlayFx==TEXT("pour"))ThrowFrom=RayStart+RayDir*7;
    }
}

void AFjordPawn::GripDown(bool Left)
{
    if(bCharge||bHeld||bWait||bPreview||bBusy||bTalking)return;
    GripAction(Buttons.Down(Left));
}
void AFjordPawn::GripAction(FjordGesture::Grips::Action Action)
{
    using A=FjordGesture::Grips::Action;
    switch(Action)
    {
        case A::Pair:
            if(bDesktop||!Tracked(PalmL)||!Tracked(PalmR)){Buttons.Cancel();return;}
            CloseWheel();PowerMode.Reset();
            PriorSpan=PalmR->GetComponentLocation()-PalmL->GetComponentLocation();
            BaseSpan=FMath::Max(8.,PriorSpan.Size());BaseZoom=Zoom;
            BothStart=(PalmR->GetComponentLocation()+PalmL->GetComponentLocation())*.5;
            PairAnchor=ViewShift;Haptic(true,.26f);Haptic(false,.26f);
            break;
        case A::Unpair: Haptic(false,.15f);Haptic(true,.15f);break;
        case A::Pause: Order(TEXT("pause"));Haptic(true,.19f);break;
        case A::Think: Order(TEXT("idea"));break;
        case A::Lift: Lift();break;
        case A::Wheel: OpenWheel();break;
        case A::Drop: Drop();break;
        default:break;
    }
}
void AFjordPawn::ChangeTilt(float V)
{
    if(!bMenu&&bGlobe&&!Buttons.Pairing&&FMath::Abs(V)>.15f)
        Tilt=FMath::Clamp(Tilt+V*GetWorld()->GetDeltaSeconds()*76.,-86.,86.);
}
void AFjordPawn::SwitchView()
{
    if(bHeld||bPreview||bWait||bCharge||Buttons.Pairing)return;
    CloseWheel();PowerMode.Reset();Zoom=bGlobe?.048f:.018f;
    ViewShift=FVector::ZeroVector;Tilt=0;
}
void AFjordPawn::WorldMotion(float Dt)
{
    if(Buttons.Pairing)
    {
        const FVector R=PalmR->GetComponentLocation(),L=PalmL->GetComponentLocation(),Span=R-L;
        const FVector Motion=(R+L)*.5-BothStart;
        ViewShift=(PairAnchor+Motion).GetClampedToMaxSize(38.);
        const double Turn=FjordGesture::DeltaYaw(PriorSpan.X,PriorSpan.Y,Span.X,Span.Y);
        Angle+=static_cast<float>(FjordGesture::Limit(Turn,-15.,15.));
        if(bGlobe)Tilt=FMath::Clamp(Tilt+(Span.Z-PriorSpan.Z)*1.2,-86.,86.);
        PriorSpan=Span;
        const float Desired=static_cast<float>(FjordGesture::Scale(BaseZoom,Span.Size(),BaseSpan));
        Zoom=FMath::FInterpTo(Zoom,Desired,Dt,18.f);
        Edge(Aqua,L,R,.079);
        Sprite(Amber,L,.55);Sprite(Amber,R,.55);
    }
    const bool Show=FjordGesture::Globe(bGlobe,Zoom);
    if(Show!=bGlobe)
    {
        bGlobe=Show;Table->SetHiddenInGame(bGlobe,true);
        Globe->SetHiddenInGame(!bGlobe);
        Hover.Reset();PowerMode.Reset();Haptic(true,.37f);
    }
    if(!bGlobe)return;
    const FVector P=Anchor+ViewShift+FVector(0,0,17);
    FRotator R(56.+Tilt,Facing.Yaw+Angle,0);
    Globe->SetWorldTransform(FTransform(R,P,FVector(Zoom*12.5f)));
    const FVector Mark=Globe->GetComponentTransform().TransformPosition(FVector(0,0,107));
    Sprite(Amber,Mark,.86+.18*FMath::Sin(GetWorld()->GetTimeSeconds()*3));
}
void AFjordPawn::RefreshWheel()
{
    RefreshModelSettings();
    if(ModelPage!=EModelPage::Closed)return;
    if(!MenuFrame.IsValid())return;
    const auto& Pages=MenuFrame->GetArrayField(TEXT("wheel"));
    if(!Pages.IsValidIndex(WheelPage))return;
    const auto& Rows=Pages[WheelPage]->AsArray();
    if(Rows.Num()!=8)return;
    MenuVerbs.SetNum(Rows.Num());MenuIds.SetNum(Rows.Num());
    for(int32 I=0;I<Rows.Num();I++)
    {
        const auto& Row=Rows[I]->AsArray();
        if(Row.Num()!=4)return;
        MenuVerbs[I]=Row[2]->AsString();MenuIds[I]=Row[3]->AsString();
        const bool Home=bGlobe&&MenuVerbs[I]==TEXT("globe");
        const FString Title=Home?FString(TEXT("返回")):Row[0]->AsString();
        const FString Detail=Home?FString(TEXT("营地")):Row[1]->AsString();
        WheelCaption(I,Title,Detail);
    }
}
void AFjordPawn::OpenWheel()
{
    if(bMenu){CloseWheel();return;}
    if(bHeld||bCharge||bWait||bPreview||bTalking||bBusy||bPending||Buttons.Pairing)return;
    PowerMode.Reset();
    const FVector Eye=Eyes->GetComponentLocation();
    FVector Dir=Eyes->GetForwardVector();
    if(!bDesktop&&Tracked(PalmL))
    {
        const FVector ToLeft=(PalmL->GetComponentLocation()-Eye).GetSafeNormal();
        Dir=(Dir*.70+ToLeft*.30).GetSafeNormal();
    }
    const FVector P=Eye+Dir*(bDesktop?76.:62.);
    Wheel->SetWorldLocationAndRotation(P,(Eye-P).Rotation());
    Card->SetHiddenInGame(true);
    WheelPage=0;RefreshWheel();bMenu=true;HoverSlot=-1;Wheel->SetHiddenInGame(false,true);Haptic(true,.31f);
}
void AFjordPawn::CloseWheel()
{
    if(ModelPage!=EModelPage::Closed)
        for(const auto& Detail:Details)Detail->SetColorAndOpacity(FSlateColor(FLinearColor(.63f,.77f,.78f)));
    ModelPage=EModelPage::Closed;
    Card->SetHiddenInGame(false);
    bMenu=false;Wheel->SetHiddenInGame(true,true);HoverSlot=-1;
    for(const auto& Label:Labels)Label->SetColorAndOpacity(FSlateColor(FLinearColor(1,.84f,.57f)));
}
void AFjordPawn::AimAtMenu()
{
    const FTransform& Transform=Wheel->GetComponentTransform();
    const FVector Q=Transform.InverseTransformPosition(RayStart);
    const FVector U=Transform.InverseTransformVector(RayDir);
    const double D=U.X<-.001?-Q.X/U.X:-1.;
    const FVector Point=Q+D*U;
    int32 Slot=D>0?FjordGesture::Slot(-Point.Y,Point.Z):-1;
    if(D>0&&Point.Y*Point.Y+Point.Z*Point.Z<5.*5.)Slot=8;
    if(!ModelSlotEnabled(Slot))Slot=-1;
    if(Slot!=HoverSlot)
    {
        if(Labels.IsValidIndex(HoverSlot))Labels[HoverSlot]->SetColorAndOpacity(FSlateColor(FLinearColor(1,.84f,.57f)));
        HoverSlot=Slot;
        if(Labels.IsValidIndex(Slot))
        {
            Labels[Slot]->SetColorAndOpacity(FSlateColor(FLinearColor(.22f,1,.91f)));
            Haptic(false,.13f,.032f);
        }
    }
    if(D>0)
    {
        const FVector At=Transform.TransformPosition(Point+FVector(1.2,0,0));
        if(!bDesktop)Edge(Aqua,RayStart,At,.058);
        Sprite(Aqua,At,.26);
    }
    if(Slot==8)
    {
        FVector Last=FVector::ZeroVector;
        for(int32 I=0;I<=32;I++)
        {
            const double X=UE_DOUBLE_PI*I/16.;
            const FVector P=Transform.TransformPosition(FVector(1,-5.*FMath::Sin(X),5.*FMath::Cos(X)));
            if(I)Edge(Aqua,Last,P,.09);
            Last=P;
        }
    }
    else if(Slot>=0)
    {
        const double A=UE_DOUBLE_PI*Slot/4.;
        FVector Last=FVector::ZeroVector;
        for(int32 I=0;I<=14;I++)
        {
            const double X=A-.355+.71*I/14;
            const FVector P=Transform.TransformPosition(FVector(1,-15.92*FMath::Sin(X),15.92*FMath::Cos(X)));
            if(I)Edge(Aqua,Last,P,.11);
            Last=P;
        }
    }
}
void AFjordPawn::Choose(int32 Slot)
{
    if(Slot<0)return;
    if(Slot==8||ModelPage!=EModelPage::Closed){ChooseModelSetting(Slot);return;}
    if(!MenuVerbs.IsValidIndex(Slot))return;
    const FString Verb=MenuVerbs[Slot],Id=MenuIds[Slot];
    Haptic(false,.28f);
    if(Verb==TEXT("page"))
    {
        WheelPage=FCString::Atoi(*Id);
        RefreshWheel();return;
    }
    CloseWheel();
    if(Verb==TEXT("globe")){SwitchView();return;}
    if(Verb==TEXT("aim")){Arm(Id);return;}
    if(bGlobe)SwitchView();
    Order(Verb,Id);
}
void AFjordPawn::Arm(const FString& Kind)
{
    if(bHeld||bPending||bTalking||bBusy||bCharge||bWait||bPreview||Buttons.Pairing)return;
    if(bGlobe)SwitchView();
    CloseWheel();PowerMode=Kind;Trace.Reset();Haptic(false,.2f);
}
void AFjordPawn::Pick()
{
    if(bMenu){Choose(HoverSlot);return;}
    if(bHeld||bWait||bCharge||bPreview||bTalking||Buttons.Pairing)return;
    if(bGlobe)
    {
        const FVector V=Globe->GetComponentLocation()-RayStart;
        const double D=FVector::DotProduct(V,RayDir);
        if(D>0 && (V-RayDir*D).Size()<Zoom*1350.)SwitchView();
        return;
    }
    if(!PowerMode.IsEmpty())
    {
        if(!bHasPoint){Haptic(false,.1f);return;}
        bCharge=true;ChargeAge=0;Trace.Reset();
        Trace.Add(FVector2D(Landing.X,Landing.Y));Haptic(false,.26f);
    }
    else if(People.Contains(Hover)){Order(TEXT("select"),Hover);Haptic(false,.18f);}
}
void AFjordPawn::TriggerUp()
{
    if(!bCharge)return;
    bCharge=false;
    const bool Circle=PowerMode==TEXT("ring");
    if(Circle&&Trace.Num()>3&&FVector2D::Distance(Trace[0],Trace.Last())<28.)Trace.Pop();
    if(!bHasPoint || (Circle&&Trace.Num()<3) || (!Circle&&ChargeAge<.23f))
    {
        Trace.Reset();Haptic(false,.15f);return;
    }
    if(!Circle){Trace.Reset();Trace.Add(FVector2D(Landing.X,Landing.Y));}
    ThrowFrom=RayStart+RayDir*10;
    Order(PowerMode,FString(),Trace);bWait=true;
}
void AFjordPawn::Lift()
{
    if(bBusy||bMenu||bGlobe||bPreview||bTalking||bWait||bHeld||bPending||bCharge||Hover.IsEmpty()||!PowerMode.IsEmpty())
    {
        Buttons.Carrying=false;return;
    }
    bHeld=true;bHandVisible=false;GripAge=0;Holding=Hover;
    GrabStart=PalmR->GetComponentLocation();
    Order(TEXT("grab"),Holding);
}
void AFjordPawn::Drop()
{
    if(!bHeld)return;
    bHeld=false;bHandVisible=false;
    if(!bHasPoint){Order(TEXT("cancel"));Haptic(false,.16f);}
    else
    {
        FPath Target;
        Target.Add(FVector2D(Landing.X,Landing.Y));
        Order(TEXT("drop"),Holding,Target);
        bWait=true;
    }
    Holding.Reset();
}
void AFjordPawn::Accept()
{
    if(bMenu){Choose(HoverSlot);return;}
    if(bHeld||bWait||bCharge||Buttons.Pairing||bBusy||bTalking)return;
    if(!PowerMode.IsEmpty()&&!bPreview)return;
    Order(TEXT("ok"));
}
void AFjordPawn::Back()
{
    if(bMenu){CloseWheel();return;}
    const bool LocalOnly=(!PowerMode.IsEmpty()||Buttons.Pairing)&&!bPreview&&!bWait&&!bHeld;
    CancelHand(false);
    if(!LocalOnly)Order(TEXT("cancel"));
}
void AFjordPawn::Talk()
{
    if(bBusy||bTalking||bMenu||bPending||bHeld||bPreview||bCharge||bWait||Buttons.Pairing||!PowerMode.IsEmpty())return;
    bTalking=true;Order(TEXT("voice"));Haptic(true,.16f);
}
void AFjordPawn::Release()
{
    if(!bTalking)return;
    bTalking=false;Order(TEXT("release"));
}
void AFjordPawn::CancelHand(bool Notify)
{
    if(Notify&&(bHeld||bTalking||bWait||bPreview))Order(TEXT("cancel"));
    CloseWheel();Buttons.Cancel();
    bHeld=bTalking=bHandVisible=bPreview=bWait=bCharge=false;
    Holding.Reset();PowerMode.Reset();Trace.Reset();Haptic(false,0);Haptic(true,0);
}

void AFjordPawn::HandStep(float Dt)
{
    for(auto& Group:LinesThisFrame)Group.Reset();
    SpellAge+=Dt;GripAge+=Dt;
    if(HapticL>0&&(HapticL-=Dt)<=0)Haptic(true,0);
    if(HapticR>0&&(HapticR-=Dt)<=0)Haptic(false,0);
    const bool Missing=!bDesktop&&((Buttons.Pairing&&(!Tracked(PalmL)||!Tracked(PalmR)))||
        ((bCharge||bHeld||bMenu||Buttons.R)&&!Tracked(Aim))||((Buttons.L||bTalking)&&!Tracked(PalmL)));
    if(Missing||bFailed)
    {
        if(!bLinkLost)CancelHand(true);
        bLinkLost=true;
    }
    else
    {
        bLinkLost=false;GripAction(Buttons.Tick(Dt));
    }
    WorldMotion(Dt);
    if(bCharge)
    {
        const float Was=ChargeAge;
        ChargeAge+=Dt;
        if(Was<.23f&&ChargeAge>=.23f)Haptic(false,.25f,.04f);
        if(Was<.8f&&ChargeAge>=.8f)Haptic(false,.42f);
    }
}
void AFjordPawn::AimAtPeople()
{
    RayStart=Eyes->GetComponentLocation();RayDir=Eyes->GetForwardVector();
    bHasPoint=false;Hover.Reset();Tip.Reset();
    if(bDesktop)
    {
        if(auto* PC=Cast<APlayerController>(GetController()))
            PC->DeprojectMousePositionToWorld(RayStart,RayDir);
    }
    else if(Tracked(Aim))
    {
        RayStart=Aim->GetComponentLocation();RayDir=Aim->GetForwardVector();
    }
    else { Tip=TEXT("等待右手柄追踪");return; }
    if(bMenu){AimAtMenu();Tip=TEXT("指向一格并扣右扳机 · B 收起");return;}
    if(Buttons.Pairing){Tip=TEXT("双手拉开放大 · 合拢缩小 · 转腕旋转");return;}
    if(bGlobe)
    {
        Tip=bDesktop?TEXT("点击星球或按 P 返回营地"):TEXT("对准星球扣扳机返回营地");
        if(!bDesktop)Edge(Aqua,RayStart,RayStart+RayDir*82,.07);
        return;
    }
    const FTransform Basis=Table->GetComponentTransform();
    const double T=RayDir.Z<-.001?(Table->GetComponentLocation().Z-RayStart.Z)/RayDir.Z:-1.;
    const FVector Cursor=RayStart+RayDir*FMath::Clamp(T,0.,400.);
    Landing=Basis.InverseTransformPosition(Cursor);
    bHasPoint=T>0 && T<400. && FjordGesture::OnLand(Landing.X,Landing.Y);
    double HitDistance=T>0?FMath::Min(T,300.):185.,Best=1000.;
    auto Test=[&](const FString& Id,FVector At,double Radius){
        const double Along=FVector::DotProduct(At-RayStart,RayDir);
        if(Along<=0||Along>380)return;
        const double Miss=(RayStart+RayDir*Along-At).Size();
        const double Score=Miss/Radius+.0007*Along;
        if(Miss<Radius&&Score<Best){Hover=Id;HitDistance=Along;Best=Score;}
    };
    for(const auto& Pair:People)
    {
        const FVector At=Pair.Value.Body->GetComponentLocation();
        const bool Picked=Pair.Key==Holding;
        if(!Picked)for(int32 H:{36,91,142})Test(Pair.Key,At+FVector::UpVector*Zoom*H,Zoom*41.f+1.15);
        if(!Picked&&Pair.Key==Selected)Halo(Amber,At+FVector(0,0,.31),Zoom*47,.18);
        if(Pair.Value.Blessed)
        {
            const double Now=GetWorld()->GetTimeSeconds();
            for(int32 J=0;J<8;J++)
            {
                const double A=Now*1.5+2.4*J;
                const FVector Offset(36*FMath::Cos(A),36*FMath::Sin(A),FMath::Fmod(64.*Now+23.*J,204.));
                Sprite(Amber,At+Zoom*Offset,FMath::Clamp(Zoom*1.7f,.10f,.4f));
            }
        }
    }
    if(!bHeld)Test(TEXT("spring"),Spring->GetComponentLocation()+FVector(0,0,Zoom*5),Zoom*121+.5);
    for(const auto& P:Rest)
    {
        const FVector At=Basis.TransformPosition(P.Value);
        if(P.Key!=Holding)Test(P.Key,At+FVector(0,0,6*Zoom),Zoom*57+1.2);
    }
    if(bHeld)
    {
        Tip=bHasPoint?(bDesktop?TEXT("松开中键放下 · 送到火塘入库 · Q 放回"):TEXT("松开落地 · 柴捆和野莓可送到火塘 · B 放回")):TEXT("请指向营地内的空地");
        if(People.Contains(Holding)&&bHasPoint)Tip=bDesktop?TEXT("松开中键放下 · Q 放回"):TEXT("松开右握把放下 · B 放回原处");
        const double Rise=bDesktop?0.:FMath::Clamp(PalmR->GetComponentLocation().Z-GrabStart.Z,-5.,25.);
        const FVector Lifted=Cursor+FVector(0,0,10.+Rise);
        if(bHasPoint)
        {
            if(Holding==TEXT("spring"))
            {
                const double Now=GetWorld()->GetTimeSeconds();
                const FVector Water=RayStart+RayDir*(bDesktop?37.:13.);
                Sprite(Aqua,Water,1.24);
                for(int i=0;i<19;i++)
                {
                    const double Ang=Now*3.+i*2.4;
                    Sprite(Aqua,Water+FVector(1.55*sin(Ang),1.81*cos(Ang),.52*sin(Ang*4)),.23+.05*(i%4));
                }
                Edge(Aqua,Water,Cursor,.061);Halo(Aqua,Cursor+FVector(0,0,.15),178*Zoom,.13);
                Halo(Amber,Hearth->GetComponentLocation()+FVector(0,0,.32),Zoom*79,.12);
                Tip=bDesktop?TEXT("松开中键洒水 · Q 倒回石泉"):TEXT("松开右握把洒水 · B 倒回石泉");
                return;
            }
            FVector Pos=Lifted;
            const double Ease=FMath::SmoothStep(0.,.18,static_cast<double>(GripAge));
            if(FResident* P=People.Find(Holding))
            {
                Pos=FMath::Lerp(Basis.TransformPosition(P->Goal),Lifted,Ease);
                P->Body->SetWorldLocation(Pos);
            }
            if(auto** Obj=Objects.Find(Holding))
            {
                if(Rest.Contains(Holding))Pos=FMath::Lerp(Basis.TransformPosition(Rest[Holding]),Lifted,Ease);
                (*Obj)->SetWorldLocation(Pos);
                Halo(Amber,Hearth->GetComponentLocation()+FVector(0,0,.34),Zoom*135,.16);
            }
            Halo(Aqua,Cursor+FVector(0,0,.18),FMath::Max(1.4f,Zoom*43.f));Edge(Aqua,Cursor,Pos,.061);
            Edge(Aqua,RayStart,Pos,.07);
        }
        return;
    }
    if(!PowerMode.IsEmpty())
    {
        if(bCharge&&PowerMode==TEXT("ring")&&bHasPoint)
        {
            FVector2D Q(Landing.X,Landing.Y);
            if(Trace.IsEmpty()||FVector2D::Distance(Q,Trace.Last())>35.)
            {
                if(Trace.Num()>=32)
                {
                    FPath Short;
                    for(int32 I=0;I<Trace.Num();I+=2)Short.Add(Trace[I]);
                    Trace=MoveTemp(Short);
                }
                Trace.Add(Q);
            }
        }
        if(!bWait&&!bPreview)
        {
            Tip=PowerMode==TEXT("ring")?TEXT("按住右扳机圈住族人 · 松开预览"):
                PowerMode==TEXT("bloom")?TEXT("指向野莓或芦苇 · 按住扳机蓄力再松开"):
                PowerMode==TEXT("gale")?TEXT("指向族人 · 按住扳机为他们引来顺风"):
                PowerMode==TEXT("rain")?TEXT("对准石泉或植被 · 按住扳机蓄力再松开"):TEXT("对准杉树或来敌 · 按住扳机蓄力再松开");
            if(bDesktop)Tip.ReplaceInline(TEXT("右扳机"),TEXT("左键"));
            if(bDesktop)Tip.ReplaceInline(TEXT("扳机"),TEXT("左键"));
            if(!bHasPoint)Tip=bDesktop?TEXT("将鼠标移到营地 · Q 取消"):TEXT("将手心指向营地 · B 取消");
        }
        DrawPath();
        return;
    }
    if(People.Contains(Hover))Halo(Aqua,People[Hover].Body->GetComponentLocation()+FVector(0,0,.22),Zoom*50);
    if(Rest.Contains(Hover))Halo(Aqua,Basis.TransformPosition(Rest[Hover]),Zoom*57,.15);
    if(!Hover.IsEmpty()&&!bPending&&Selected!=Hover&&!bBusy)
        Tip=bDesktop?TEXT("按住鼠标中键拖动，松开放下"):TEXT("长握右握把提起 · 松开放下");
    if(Hover==TEXT("spring")&&!bPending&&!bBusy)
    {
        Halo(Aqua,Spring->GetComponentLocation()+FVector(0,0,.45),Zoom*126,.105);
        Tip=bDesktop?TEXT("按住中键捧水，松开浇地或浇灭火塘"):TEXT("长握右握把捧水，松开浇地或浇灭火塘");
    }
    if(!bDesktop)Edge(Hover.IsEmpty()?Amber:Aqua,RayStart,RayStart+RayDir*HitDistance,.065);
}
void AFjordPawn::DrawPath()
{
    const int32 C=Hue(PowerMode);
    const FTransform Basis=Table->GetComponentTransform();
    if(PowerMode==TEXT("ring"))
    {
        FVector First=FVector::ZeroVector,Prev=First;
        for(int32 I=0;I<Trace.Num();I++)
        {
            const FVector P=Basis.TransformPosition(FVector(Trace[I],5));
            if(I==0) First=P;else Edge(Amber,Prev,P,.16);
            Prev=P;
        }
        if(Trace.Num()>=3)Edge(bCharge?Aqua:Amber,Prev,First,.12);
    }
    else if(bPreview||bWait||bHasPoint)
    {
        const bool Locked=(bPreview||bWait)&&!Trace.IsEmpty();
        const FVector Point=Locked?FVector(Trace[0],6):FVector(Landing.X,Landing.Y,6);
        const double Radius=PowerMode==TEXT("bloom")?285.:PowerMode==TEXT("gale")?420.:242.;
        Halo(C,Basis.TransformPosition(Point),Radius*Zoom,.16);
        if(PowerMode==TEXT("rain"))
        {
            for(auto* Target:{Spring,Reeds})Halo(Aqua,Target->GetComponentLocation()+FVector(0,0,.32),96*Zoom,.09);
        }
        else if(PowerMode==TEXT("bolt")&&Pine->IsVisible())Halo(Violet,Pine->GetComponentLocation()+FVector(0,0,.27),70*Zoom,.11);
    }
    if(!bPreview&&!bWait&&bHasPoint)
    {
        const FVector At=Basis.TransformPosition(Landing);
        const FVector Palm=RayStart+RayDir*(bDesktop?24.:10.);
        const float U=bCharge?FMath::Min(1.f,ChargeAge/.8f):0;
        if(!bDesktop||bCharge)Sprite(C,Palm,.35+1.22*U);
        const double Time=GetWorld()->GetTimeSeconds();
        if(bCharge)for(int J=0;J<11;J++)
        {
            const double A=Time*5+J*2.4;
            Sprite(C,Palm+FVector(FMath::Cos(A),FMath::Sin(A),.57*FMath::Sin(A*3))*(3.4-U),.15+.09*U);
        }
        if(!bDesktop)Edge(C,Palm,At,.059);
        Sprite(C,At,.43);
    }
}

void AFjordPawn::Sprite(int32 Index,FVector At,double Size)
{
    LinesThisFrame[Index].Emplace(FQuat::Identity,At,FVector(Size));
}
void AFjordPawn::Edge(int32 Index,FVector A,FVector B,double Width)
{
    const FVector D=B-A;
    if(D.SizeSquared()<.0000001)return;
    LinesThisFrame[Index].Emplace(FQuat::FindBetweenNormals(FVector::UpVector,D.GetSafeNormal()),(A+B)*.5,
        FVector(Width,Width,.54*D.Size()+.022));
}
void AFjordPawn::Halo(int32 Index,FVector P,double Radius,double Width)
{
    FVector Prev=P+FVector(Radius,0,0);
    for(int32 J=1;J<=36;J++)
    {
        const double A=UE_DOUBLE_PI*J/18.;
        const FVector Q=P+FVector(FMath::Cos(A),FMath::Sin(A),0)*Radius;
        Edge(Index,Prev,Q,Width);Prev=Q;
    }
}
void AFjordPawn::RenderMagic()
{
    if(FireLight)FireLight->SetVisibility(bFire&&!bGlobe);
    if(bGlobe)return;
    const FTransform Basis=Table->GetComponentTransform();
    const double Now=GetWorld()->GetTimeSeconds();
    const FVector Fire=Hearth->GetComponentLocation();
    if(Turf)
    {
        const FVector Origin=Basis.GetLocation(),Row=Basis.GetUnitAxis(EAxis::X)/Zoom;
        Turf->SetVectorParameterValue(TEXT("RootXY"),FLinearColor(Origin.X,Origin.Y,0.f));
        Turf->SetVectorParameterValue(TEXT("RowXY"),FLinearColor(Row.X,Row.Y,0.f));
        static const FName Areas[]={TEXT("Damp0"),TEXT("Damp1"),TEXT("Damp2"),TEXT("Damp3"),TEXT("Damp4"),TEXT("Damp5")};
        for(int I=0;I<6;I++)
        {
            FVector Patch=Patches.IsValidIndex(I)?Patches[I]:FVector::ZeroVector;
            const FVector At=Basis.TransformPosition(FVector(Patch.X,Patch.Y,0.));
            Turf->SetVectorParameterValue(Areas[I],FLinearColor(At.X,At.Y,Patch.Z*Zoom));
        }
    }
    if(bFire&&FireLight)
    {
        FireLight->SetAttenuationRadius(566*Zoom);
        FireLight->SetIntensity(static_cast<float>(Zoom*Zoom*(2435.+165.*sin(Now*7.)+75.*sin(Now*24.))));
    }
    if(bFire)for(int J=0;J<15;J++)
    {
        const double A=J*2.4,T=FMath::Fmod(1.45*Now+J*.13,1.);
        const FVector P=Fire+Zoom*FVector(17*FMath::Sin(A),18*FMath::Cos(A),14);
        Edge(J%3?Ember:Amber,P,P+Zoom*FVector(5*FMath::Sin(T*7.),0,23+T*41),Zoom*(8-5*T));
    }
    if(bWard)
    {
        Halo(Aqua,Fire+FVector(0,0,Zoom*5),525*Zoom,Zoom*2.);
        for(int J=0;J<16;J++)
        {
            const double A=J*UE_DOUBLE_PI/8.+.14*Now;
            const FVector D(cos(A),sin(A),0.);
            const FVector P=Fire+D*(525*Zoom);
            Edge(Aqua,P,P+Zoom*FVector(0,0,63.+32.*sin(3*Now+J)),Zoom*1.9);
            Sprite(Aqua,Fire+Zoom*(D*410+FVector(0,0,220.+30*sin(2*Now+J))),Zoom*3.);
        }
    }
    if(bShowOffer)Sprite(Amber,Fire+FVector(0,0,Zoom*(115.+11.*FMath::Sin(Now*3))),Zoom*15);
    for(const auto& Threat:Threats)
    {
        const FVector P=Basis.TransformPosition(Threat);
        Halo(Ember,P+FVector(0,0,.2),Zoom*47,.16);
        Edge(Ember,P,P+FVector(0,0,111*Zoom),Zoom*21);
    }
    if(EffectPath.IsEmpty()||SpellAge>=2.45f)return;
    const int32 C=PlayFx==TEXT("pour")?Aqua:Hue(PlayFx);
    FVector Focus=FVector::ZeroVector;
    for(const auto& P:EffectPath)Focus+=FVector(P,6.);
    Focus/=EffectPath.Num();
    const FVector End=Basis.TransformPosition(Focus);
    const bool Throw=PlayFx==TEXT("pour")||PlayFx==TEXT("bolt")||PlayFx==TEXT("rain");
    const float Age=SpellAge-(Throw?.36f:0.f);
    if(Age<0)
    {
        FVector Prev=ThrowFrom;
        for(int J=9;J>=0;J--)
        {
            const double T=FMath::Max(0.,SpellAge-.013*J);
            const FVector P=FMath::Lerp(ThrowFrom,End,T/.36)+FVector(0,0,16.*FjordGesture::Arc(T));
            if(J<9)Edge(C,Prev,P,.07*(10-J));
            Prev=P;
        }
        Sprite(C,Prev,1.25);return;
    }
    if(Age<.7f)Halo(C,End,(28+240*Age)*Zoom,.19*(1-Age/.78));
    if((PlayFx==TEXT("bloom")||PlayFx==TEXT("gale")||PlayFx==TEXT("kindle"))&&Age<2.2f)
    {
        const bool Gust=PlayFx==TEXT("gale"),Spark=PlayFx==TEXT("kindle");
        for(int J=0;J<70;J++)
        {
            const double U=FMath::Fmod(Age*.84+J*.137,1.);
            const double SpiralAngle=J*2.4+U*(Gust?3.:.6);
            const double Radius=(Spark?60.:Gust?405.:279.)*sqrt((J+.5)/70.)*(.75+U*.25);
            const double Rise=U*(Spark?266.:105.+(J%7)*13.);
            const FVector P=End+Zoom*FVector(cos(SpiralAngle)*Radius,sin(SpiralAngle)*Radius,Rise);
            const FVector Drift=Gust?FVector(-sin(SpiralAngle)*80.,cos(SpiralAngle)*80.,12.):FVector(3.,0.,Spark?24.:8.);
            if(U<.93)Edge(J%4||Gust?C:Amber,P,P+Drift*Zoom,(1.-U)*Zoom*(Gust?2.:4.));
        }
    }
    if(PlayFx==TEXT("pour")&&Age<.83f)
    {
        for(int j=0;j<42;j++)
        {
            const double U=Age/.83;
            const double D=U*(71+((j*17)%112));
            Sprite(Aqua,End+Zoom*FVector(cos(j*2.4)*D,sin(j*2.4)*D,4.*U*(1.-U)*(32.+(j*13)%71)),Zoom*2.5*(1.-U));
        }
    }
    if(PlayFx==TEXT("bolt")&&Age<.54f)
    {
        FRandomStream Rng(830+FMath::FloorToInt(Age*13));
        FVector Prev=End;
        for(int J=1;J<=13;J++)
        {
            const FVector P=End+Zoom*FVector(Rng.FRandRange(-52,52),Rng.FRandRange(-50,50),51.*J);
            Edge(Violet,Prev,P,Zoom*(1.5+3.*(1.-Age/.54)));
            if(J%3==1)Edge(Aqua,P,P+Zoom*FVector(93,-73,-65),Zoom*1.65);
            Prev=P;
        }
    }
    if(PlayFx==TEXT("rain")&&Age<2.)
    {
        for(int J=0;J<106;J++)
        {
            const double A=J*2.4,D=238.*FMath::Sqrt((J+.5)/106.);
            const double Z=FMath::Fmod(673.*Age+J*77.,325.);
            const FVector P=End+Zoom*FVector(D*FMath::Cos(A),D*FMath::Sin(A),325-Z);
            Edge(Aqua,P,P+Zoom*FVector(2,0,24),FMath::Max(.04f,Zoom*1.12f));
        }
    }
    if(PlayFx==TEXT("ring")&&Age<1.4)
    {
        for(int I=0;I<EffectPath.Num();I++)
        {
            auto Glow=[&](int N){return Basis.TransformPosition(FVector(EffectPath[N],6.+Age*88.));};
            Edge(Amber,Glow(I),Glow((I+1)%EffectPath.Num()),.18);
        }
    }
}
void AFjordPawn::FlushLines()
{
    for(int K=0;K<Lines.Num();K++)
    {
        auto* L=Lines[K].Get();
        auto& Data=LinesThisFrame[K];
        if(Data.IsEmpty()){L->SetVisibility(false);continue;}
        L->SetVisibility(true);
        // Reuse batches between frames and draw idle instances at zero scale.
        if(L->GetInstanceCount()<Data.Num())
        {
            const int32 Missing=Data.Num()-L->GetInstanceCount();
            TArray<FTransform> Space;
            Space.Init(FTransform(FQuat::Identity,FVector::ZeroVector,FVector::ZeroVector),Missing+24);
            L->AddInstances(Space,false,false,false);
        }
        while(Data.Num()<L->GetInstanceCount())Data.Emplace(FQuat::Identity,FVector::ZeroVector,FVector::ZeroVector);
        L->BatchUpdateInstancesTransforms(0,Data,true,true,true);
    }
}
