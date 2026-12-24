#include "FjordPawn.h"
#include "UnrealClient.h"
#include "Misc/CommandLine.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"

#include "Animation/AnimSequence.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/PointLightComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Components/InputComponent.h"
#include "Components/SceneComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WidgetComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "DrawDebugHelpers.h"
#include "Engine/DirectionalLight.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "HeadMountedDisplayFunctionLibrary.h"
#include "HttpModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "MotionControllerComponent.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/SBoxPanel.h"
#include "Materials/MaterialInterface.h"
#include "Widgets/Text/STextBlock.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl,Fjordkin,"Fjordkin");

AFjordGameMode::AFjordGameMode()
{
    DefaultPawnClass=AFjordPawn::StaticClass();
}
AFjordPawn::AFjordPawn()
{
    PrimaryActorTick.bCanEverTick=true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Tracking")));
    Eyes=CreateDefaultSubobject<UCameraComponent>(TEXT("View"));
    Eyes->SetupAttachment(GetRootComponent());
    Eyes->bLockToHmd=true;
    Eyes->SetFieldOfView(73);
    Aim=CreateDefaultSubobject<UMotionControllerComponent>(TEXT("RightAim"));
    Aim->SetupAttachment(GetRootComponent());
    Aim->SetTrackingMotionSource(FName(TEXT("RightAim")));
    PalmL=CreateDefaultSubobject<UMotionControllerComponent>(TEXT("GripLeft"));
    PalmL->SetupAttachment(GetRootComponent());
    PalmL->SetTrackingMotionSource(FName(TEXT("Left")));
    PalmR=CreateDefaultSubobject<UMotionControllerComponent>(TEXT("GripRight"));
    PalmR->SetupAttachment(GetRootComponent());
    PalmR->SetTrackingMotionSource(FName(TEXT("Right")));
    Wheel=CreateDefaultSubobject<USceneComponent>(TEXT("PowerWheel"));
    Wheel->SetupAttachment(GetRootComponent());
    Table=CreateDefaultSubobject<USceneComponent>(TEXT("Table"));
    Table->SetupAttachment(GetRootComponent());
    Card=CreateDefaultSubobject<UWidgetComponent>(TEXT("FieldBook"));
    Card->SetupAttachment(GetRootComponent());
    Card->SetWidgetSpace(EWidgetSpace::World);
    Card->SetDrawSize(FVector2D(1240,264));
    Card->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Card->SetTwoSided(true);
    Card->SetCastShadow(false);
    Card->SetRelativeScale3D(FVector(.054));
}
void AFjordPawn::BeginPlay()
{
    Super::BeginPlay();
    if (!IsLocallyControlled() && GetNetMode()!=NM_Standalone) return;
    Token=FPlatformMisc::GetEnvironmentVariable(TEXT("FJORD_SESSION"));
    const FString Port=FPlatformMisc::GetEnvironmentVariable(TEXT("FJORD_PORT"));
    BaseUrl=TEXT("http://127.0.0.1:")+(Port.IsNumeric()?Port:FString(TEXT("18765")));
    bDesktop=!UHeadMountedDisplayFunctionLibrary::IsHeadMountedDisplayEnabled();
    if (bDesktop)
    {
        Eyes->bLockToHmd=false;
        Eyes->SetRelativeRotation(FRotator(-20,0,0));
        if (APlayerController* PC=Cast<APlayerController>(GetController()))
        {
            PC->bShowMouseCursor=true;
            PC->SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false));
        }
    }
    #if !UE_BUILD_SHIPPING
    bTouchTest=bDesktop&&FParse::Param(FCommandLine::Get(),TEXT("NoHMD"))&&FParse::Param(FCommandLine::Get(),TEXT("FjordTouchTrace"));
    if(bTouchTest)bDesktop=false;
    #endif
    const FSlateBrush* Matte=FCoreStyle::Get().GetBrush("WhiteBrush");
    const TSharedRef<SBorder> Panel=SNew(SBorder)
        .BorderImage(Matte).BorderBackgroundColor(FLinearColor(.42f,.268f,.119f))
        .Padding(FMargin(1.8f,3.5f))
        [
            SNew(SBorder).BorderImage(Matte)
            .BorderBackgroundColor(FLinearColor(.009f,.021f,.024f))
            .Padding(FMargin(23,12)).VAlign(VAlign_Center)
            [
                SNew(SVerticalBox)
                +SVerticalBox::Slot().AutoHeight().Padding(0,2,0,8)
                [
                    SAssignNew(LineOfDay,STextBlock).Justification(ETextJustify::Center)
                    .ColorAndOpacity(FLinearColor(.93f,.672f,.302f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Bold",36))
                ]
                +SVerticalBox::Slot().AutoHeight().Padding(134,0,134,6)
                [
                    SNew(SBorder).BorderImage(Matte).Padding(FMargin(0,1))
                    .BorderBackgroundColor(FLinearColor(.27f,.19f,.08f))
                ]
                +SVerticalBox::Slot().AutoHeight()
                [
                    SAssignNew(Activity,STextBlock).Justification(ETextJustify::Center)
                    .ColorAndOpacity(FLinearColor(.47f,.803f,.755f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Regular",31))
                ]
                +SVerticalBox::Slot().AutoHeight()
                [
                    SAssignNew(FeelingLine,STextBlock).Justification(ETextJustify::Center)
                    .ColorAndOpacity(FLinearColor(.99f,.8f,.46f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Regular",31))
                    .Visibility(EVisibility::Collapsed)
                ]
                +SVerticalBox::Slot().AutoHeight()
                [
                    SAssignNew(LifeLine,STextBlock).Justification(ETextJustify::Center)
                    .ColorAndOpacity(FLinearColor(.78f,.85f,.84f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Regular",28))
                    .Visibility(EVisibility::Collapsed)
                ]
                +SVerticalBox::Slot().AutoHeight().Padding(0,4)
                [
                    SAssignNew(Status,STextBlock).Justification(ETextJustify::Center)
                    .ColorAndOpacity(FLinearColor(.96f,.92f,.796f))
                    .Font(FCoreStyle::GetDefaultFontStyle("Regular",34)).WrapTextAt(1176)
                ]
            ]
        ];
    Card->SetSlateWidget(Panel);
    Note=Token.IsEmpty()?TEXT("请通过 Start.ps1 启动聚落"):TEXT("正在连接聚落");
    PlaceScene();
    SetupHands();
    LoadModelSettings();
    Center();
    Paint();
}
void AFjordPawn::Center()
{
    Facing=FRotator(0,Eyes->GetComponentRotation().Yaw,0);
    Anchor=Eyes->GetComponentLocation()+Facing.RotateVector(FVector(119,0,-57));
    FocusPoint=FVector::ZeroVector;
    Zoom=.048f;Angle=0;Tilt=0;ViewShift=FVector::ZeroVector;
    CancelHand(true);
    const FVector Sign=Anchor+Facing.RotateVector(FVector(0,0,52));
    Card->SetWorldLocation(Sign);
    Card->SetWorldRotation((Eyes->GetComponentLocation()-Sign).Rotation());
    Table->SetWorldTransform(FTransform(Facing,Anchor,FVector(Zoom)));
}
UObject* AFjordPawn::Asset(const FString& Folder,const FString& Name,UClass* Type)
{
    const FString Path=TEXT("/Game/Fjord/")+Folder+TEXT("/")+Name+TEXT(".")+Name;
    if (const auto* Item=Assets.Find(Path)) return Item->Get();
    UObject* Loaded=StaticLoadObject(Type,nullptr,*Path);
    Assets.Add(Path,Loaded);
    if (!Loaded) UE_LOG(LogTemp,Error,TEXT("Fjordkin missing asset %s"),*Path);
    return Loaded;
}
UStaticMeshComponent* AFjordPawn::Scenery(const FString& Name,FVector Spot,float Scale,float Yaw)
{
    auto* C=NewObject<UStaticMeshComponent>(this);
    AddInstanceComponent(C);
    C->SetupAttachment(Table);
    C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    C->SetHiddenInGame(bGlobe);
    C->SetStaticMesh(Cast<UStaticMesh>(Asset(TEXT("Camp"),TEXT("SM_")+Name,UStaticMesh::StaticClass())));
    C->SetRelativeLocationAndRotation(Spot,FRotator(0,Yaw,0));
    C->SetRelativeScale3D(FVector(Scale));
    C->RegisterComponent();
    return C;
}
void AFjordPawn::PlaceScene()
{
    auto* Stars=NewObject<UStaticMeshComponent>(this);
    AddInstanceComponent(Stars);
    Stars->SetupAttachment(GetRootComponent());
    Stars->SetStaticMesh(LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Sphere.Sphere")));
    Stars->SetMaterial(0,Cast<UMaterialInterface>(Asset(TEXT("Camp"),TEXT("M_North"),UMaterialInterface::StaticClass())));
    Stars->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Stars->SetCastShadow(false);
    Stars->SetRelativeScale3D(FVector(240.));
    Stars->RegisterComponent();
    // A warm key and cold fill keep a fixed exposure on the small rotating camp.
    auto Sun=[this](FRotator Rot,float Intensity,FLinearColor Tint,bool Shadows)
    {
        auto* L=GetWorld()->SpawnActor<ADirectionalLight>();
        if (!L) return;
        auto* Light=CastChecked<UDirectionalLightComponent>(L->GetLightComponent());
        Light->SetMobility(EComponentMobility::Movable);
        if(Shadows){Sunlight=Light;Light->SetDynamicShadowDistanceMovableLight(640.f);}
        else if(!Skylight)Skylight=Light;
        Light->SetCastShadows(Shadows);
        Light->SetIntensity(Intensity);
        Light->SetLightColor(Tint);
        L->SetActorRotation(Rot);
    };
    Sun(FRotator(-48,37,0),3.78f,FLinearColor(1,.79f,.52f),true);
    Sun(FRotator(-39,214,0),3.44f,FLinearColor(.45f,.72f,1),false);
    Sun(FRotator(38,-50,0),1.25f,FLinearColor(.59f,.54f,.49f),false);
    Turf=Scenery(TEXT("fen"),FVector(0,0,.52f))->CreateDynamicMaterialInstance(0);
    FireLight=NewObject<UPointLightComponent>(this);
    AddInstanceComponent(FireLight);
    FireLight->SetupAttachment(Table);
    FireLight->SetRelativeLocation(FVector(-52,52,66));
    FireLight->SetMobility(EComponentMobility::Movable);
    FireLight->SetCastShadows(false);
    FireLight->SetLightColor(FLinearColor(1.f,.365f,.087f));
    FireLight->SetIntensity(0.f);
    FireLight->RegisterComponent();
    Spring=Scenery(TEXT("spring"),FVector(770,650,0),1.39f);
    Reeds=Scenery(TEXT("rushes"),FVector(610,485,0));
    Scenery(TEXT("lean"),FVector(280,-771,0),1.23f,51);
    Scenery(TEXT("lean"),FVector(633,-595,0),1.09f,24);
    for(int i=0;i<26;i++)
    {
        const float A=2.f*PI*i/26;
        const float R=1050.f+97.f*FMath::Sin(7*A);
        const FVector P(R*FMath::Cos(A),R*FMath::Sin(A),4);
        if(FVector::Dist2D(P,FVector(770,650,0))<245. || FVector::Dist2D(P,FVector(633,-595,0))<171.)continue;
        Scenery(TEXT("rockpile"),P,.59f+.25f*FMath::Sin(5*A),53*i);
        if(P.X>-338 && i%4!=1) Scenery(TEXT("spruce"),P,.96f+.25f*FMath::Cos(7*A),47*i);
        if(i%2==0) Scenery(TEXT("rushes"),P*.86,.85f,37*i);
    }
    // Irregular groups of spruce on the far ridge. Leave the approach to the spring clear.
    for(int i=0;i<17;i++)
    {
        const double A=-1.87+.23*i+.061*FMath::Sin(5.*i);
        const double Dist=1170.+48.*FMath::Cos(i*6.19+2.7*i);
        const FVector At(Dist*FMath::Cos(A),Dist*FMath::Sin(A),-1);
        if(FVector::Dist2D(At,FVector(770,650,0))<252.||FVector::Dist2D(At,FVector(280,-771,0))<170.) continue;
        Scenery(TEXT("spruce"),At,.63f+.28f*FMath::Cos(i*12.84f),58*i);
    }
    for (const FString& Model:{FString(TEXT("Finn")),FString(TEXT("Eira"))})
    {
        Asset(Model,TEXT("SK_")+Model,USkeletalMesh::StaticClass());
        for(const TCHAR* Clip:{TEXT("Idle"),TEXT("Work"),TEXT("Walk"),TEXT("Draw"),TEXT("Carry"),TEXT("Bless"),TEXT("Shelter"),TEXT("Flinch"),TEXT("Salute"),
            TEXT("Dance"),TEXT("Rest"),TEXT("Chat"),TEXT("Chop"),TEXT("Paddle"),TEXT("Gather"),TEXT("Pluck"),TEXT("Bind"),TEXT("Lift"),TEXT("SetDown"),TEXT("Examine"),TEXT("Weave"),TEXT("Strike"),TEXT("Tend"),TEXT("Offer"),TEXT("Receive"),TEXT("Point"),TEXT("Listen"),TEXT("Nod"),TEXT("Watch"),TEXT("Ponder"),TEXT("Kneel"),TEXT("Eat"),TEXT("Drink"),
            TEXT("Propose"),TEXT("Consider"),TEXT("Decline"),TEXT("Pledge"),TEXT("Counter"),TEXT("Withdraw")})
            Asset(Model,TEXT("A_")+Model+TEXT("_")+Clip,UAnimSequence::StaticClass());
    }
}
void AFjordPawn::AddResident(FResident& Person,const FString& Model,const FVector& Pos)
{
    Person.Model=Model;
    auto* C=Person.Body=NewObject<USkeletalMeshComponent>(this);
    AddInstanceComponent(C);
    C->SetupAttachment(Table);
    C->SetHiddenInGame(bGlobe);
    C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    C->SetSkeletalMesh(Cast<USkeletalMesh>(Asset(Model,TEXT("SK_")+Model,USkeletalMesh::StaticClass())));
    static const FLinearColor Hides[]={
        {1.19f,.77f,.38f},{.61f,.63f,.54f},{.82f,.39f,.24f},{.45f,.59f,.62f},
        {.68f,.53f,.27f},{.49f,.34f,.27f},{1.26f,1.02f,.72f},{.45f,.49f,.34f}
    };
    if(auto* Hide=C->CreateDynamicMaterialInstance(1))Hide->SetVectorParameterValue(TEXT("Pelt"),Hides[(People.Num()+7)%8]);
    C->SetRelativeScale3D(FVector(.938+.018*((5*People.Num()+1)%8)));
    C->SetRelativeLocation(Pos);
    C->RegisterComponent();
    // Determine the imported FBX forward axis from both feet in the rest pose.
    const FVector Toes=C->GetSocketLocation(TEXT("toe_l"))+C->GetSocketLocation(TEXT("toe_r"));
    const FVector Ankles=C->GetSocketLocation(TEXT("foot_l"))+C->GetSocketLocation(TEXT("foot_r"));
    Person.Offset=Table->GetComponentTransform().InverseTransformVector(Toes-Ankles).Rotation().Yaw;
    Person.Item=Scenery(TEXT("bucket"),FVector::ZeroVector);
    Person.Item->AttachToComponent(C,FAttachmentTransformRules::SnapToTargetIncludingScale,TEXT("grip_r"));
    Person.Item->SetAbsolute(false,true,false);
    Person.Fill=Scenery(TEXT("waterline"),FVector::ZeroVector);
    Person.Fill->AttachToComponent(Person.Item,FAttachmentTransformRules::SnapToTargetIncludingScale);
    Person.Item->SetVisibility(false,true);
}

void AFjordPawn::SetupPlayerInputComponent(UInputComponent* IC)
{
    Super::SetupPlayerInputComponent(IC);
    IC->BindAction(TEXT("FjordPick"),IE_Pressed,this,&AFjordPawn::Pick);
    IC->BindAction(TEXT("FjordNext"),IE_Pressed,this,&AFjordPawn::Next);
    IC->BindAction(TEXT("FjordAccept"),IE_Pressed,this,&AFjordPawn::Accept);
    IC->BindAction(TEXT("FjordBack"),IE_Pressed,this,&AFjordPawn::Back);
    IC->BindAction(TEXT("FjordWater"),IE_Pressed,this,&AFjordPawn::Water);
    IC->BindAction(TEXT("FjordFuel"),IE_Pressed,this,&AFjordPawn::Fuel);
    IC->BindAction(TEXT("FjordTalk"),IE_Pressed,this,&AFjordPawn::Talk);
    IC->BindAction(TEXT("FjordCenter"),IE_Pressed,this,&AFjordPawn::Center);
    IC->BindAction(TEXT("FjordTempo"),IE_Pressed,this,&AFjordPawn::Tempo);
    IC->BindAction(TEXT("FjordTalk"),IE_Released,this,&AFjordPawn::Release);
    IC->BindAction(TEXT("FjordPick"),IE_Released,this,&AFjordPawn::TriggerUp);
    IC->BindAction(TEXT("FjordHold"),IE_Pressed,this,&AFjordPawn::LDown);
    IC->BindAction(TEXT("FjordHold"),IE_Released,this,&AFjordPawn::LUp);
    IC->BindAction(TEXT("FjordIdea"),IE_Pressed,this,&AFjordPawn::RDown);
    IC->BindAction(TEXT("FjordIdea"),IE_Released,this,&AFjordPawn::RUp);
    IC->BindAction(TEXT("FjordLift"),IE_Pressed,this,&AFjordPawn::Lift);
    IC->BindAction(TEXT("FjordLift"),IE_Released,this,&AFjordPawn::Drop);
    IC->BindAction(TEXT("FjordWheel"),IE_Pressed,this,&AFjordPawn::OpenWheel);
    IC->BindAction(TEXT("FjordRain"),IE_Pressed,this,&AFjordPawn::SelectRain);
    IC->BindAction(TEXT("FjordBolt"),IE_Pressed,this,&AFjordPawn::SelectBolt);
    IC->BindAction(TEXT("FjordRing"),IE_Pressed,this,&AFjordPawn::SelectRing);
    IC->BindAction(TEXT("FjordGlobe"),IE_Pressed,this,&AFjordPawn::SwitchView);
    IC->BindAxis(TEXT("FjordTilt"),this,&AFjordPawn::ChangeTilt);
    IC->BindAxis(TEXT("FjordZoom"),this,&AFjordPawn::ChangeZoom);
    IC->BindAxis(TEXT("FjordOrbit"),this,&AFjordPawn::Orbit);
}
void AFjordPawn::ChangeZoom(float Delta)
{
    if(Buttons.Pairing||bMenu||bHeld||bCharge||bWait||bPreview)return;
    if(FMath::Abs(Delta)>.14f) Zoom=FMath::Clamp(Zoom*FMath::Exp(Delta*GetWorld()->GetDeltaSeconds()*1.32f),.009f,.32f);
}
void AFjordPawn::Orbit(float Delta)
{
    if(Buttons.Pairing||bMenu||bHeld||bCharge||bWait||bPreview)return;
    if(FMath::Abs(Delta)>.14f) Angle+=Delta*GetWorld()->GetDeltaSeconds()*60.f;
}
void AFjordPawn::Next()
{
    TArray<FString> Keys;
    People.GetKeys(Keys);
    Keys.Sort();
    if(!Keys.IsEmpty()) Order(TEXT("select"),Keys[(Keys.IndexOfByKey(Selected)+1)%Keys.Num()]);
}
void AFjordPawn::Order(const FString& Verb,const FString& Id,const TArray<FVector2D>& Path)
{
    if((bMenu||bCharge||bHeld||Buttons.Pairing||bPreview||bWait||!PowerMode.IsEmpty()) &&
       (Verb==TEXT("water")||Verb==TEXT("fuel")||Verb==TEXT("select")||Verb==TEXT("idea")))return;
    if(Orders.Num()<24 || Verb==TEXT("release") || Verb==TEXT("cancel") || Verb==TEXT("drop") ||
       Verb==TEXT("ai-settings") || Verb==TEXT("decision-settings"))
        Orders.Add(FOrder{Verb,Id,Path});
}
void AFjordPawn::RequestFrame()
{
    if(Token.IsEmpty() || bInFlight || UntilSend>0) return;
    // Retry an identical request on transport failure. The server de-duplicates by serial.
    if(Payload.IsEmpty())
    {
        const auto Body=MakeShared<FJsonObject>();
        Body->SetNumberField(TEXT("seq"),Serial);
        Body->SetNumberField(TEXT("dt"),FMath::Min(.3f,TimeDebt));
        TimeDebt=0;
        bHadOrder=!Orders.IsEmpty();
        if(bHadOrder)
        {
            Body->SetStringField(TEXT("verb"),Orders[0].Verb);
            Body->SetStringField(TEXT("id"),Orders[0].Id);
            if(!Orders[0].Path.IsEmpty())
            {
                TArray<TSharedPtr<FJsonValue>> Points;
                for (auto P:Orders[0].Path)
                {
                    TArray<TSharedPtr<FJsonValue>> XY;
                    XY.Add(MakeShared<FJsonValueNumber>(FMath::RoundToInt(P.X)));
                    XY.Add(MakeShared<FJsonValueNumber>(FMath::RoundToInt(P.Y)));
                    Points.Add(MakeShared<FJsonValueArray>(XY));
                }
                Body->SetArrayField(TEXT("path"),Points);
            }
        }
        const auto Writer=TJsonWriterFactory<>::Create(&Payload);
        FJsonSerializer::Serialize(Body,Writer);
    }
    bInFlight=true;
    UntilSend=.0625f;
    auto Request=FHttpModule::Get().CreateRequest();
    Request->SetURL(BaseUrl+TEXT("/step"));
    Request->SetVerb(TEXT("POST"));
    Request->SetTimeout(2.f);
    Request->SetHeader(TEXT("Content-Type"),TEXT("application/json"));
    Request->SetHeader(TEXT("X-Fjord-Session"),Token);
    Request->SetContentAsString(Payload);
    Request->OnProcessRequestComplete().BindWeakLambda(this,
        [this](FHttpRequestPtr, FHttpResponsePtr Response,bool Ok)
    {
        bInFlight=false;
        TSharedPtr<FJsonObject> Data;
        if(Ok && Response.IsValid() && Response->GetResponseCode()==200 &&
           FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Response->GetContentAsString()),Data)
           && Data.IsValid() && Data->GetIntegerField(TEXT("seq"))==Serial)
        {
            const FString ReplyTo=bHadOrder?Orders[0].Verb:FString();
            if(bHadOrder) Orders.RemoveAt(0);
            Payload.Reset();
            Serial++;
            bFailed=false;
            Apply(Data);
            if(ReplyTo==TEXT("rain")||ReplyTo==TEXT("ring")||ReplyTo==TEXT("bolt")||ReplyTo==TEXT("bloom")||ReplyTo==TEXT("gale")||ReplyTo==TEXT("drop"))
            {
                bWait=false;
                if(!bPreview){Trace.Reset();PowerMode.Reset();}
            }
        }
        else
        {
            bFailed=true;
            UntilSend=.7f;
        }
    });
    if(!Request->ProcessRequest())
    {
        bInFlight=false;
        bFailed=true;
        UntilSend=.7f;
    }
}
static FVector FjordXY(const TSharedPtr<FJsonObject>& Item)
{
    return FVector(Item->GetNumberField(TEXT("x")),Item->GetNumberField(TEXT("y")),0.);
}
void AFjordPawn::Apply(const TSharedPtr<FJsonObject>& Frame)
{
    ReadModelSettings(Frame);
    ReadHands(Frame);
    Note=Frame->GetStringField(TEXT("message"));
    if(!Frame->TryGetStringField(TEXT("annal"),News))News.Reset();
    Day=Frame->GetIntegerField(TEXT("day"));
    Power=Frame->GetIntegerField(TEXT("power"));
    WaterLevel=Frame->GetIntegerField(TEXT("water"));
    SimRate=Frame->GetIntegerField(TEXT("speed"));
    Selected=Frame->GetStringField(TEXT("selected"));
    bPending=Frame->GetBoolField(TEXT("pending"));
    const FVector Source=FjordXY(Frame->GetObjectField(TEXT("spring")));
    Spring->SetRelativeLocation(Source);
    Reeds->SetRelativeLocation(FjordXY(Frame->GetObjectField(TEXT("reeds"))));
    TSet<FString> Present;
    for(const auto& Row:Frame->GetArrayField(TEXT("people")))
    {
        const auto& Person=Row->AsObject();
        const FString Id=Person->GetStringField(TEXT("id"));
        const FString Model=Person->GetStringField(TEXT("model"));
        const FString Clip=Person->GetStringField(TEXT("clip"));
        const FString Prop=Person->GetStringField(TEXT("prop"));
        if(Model!=TEXT("Finn") && Model!=TEXT("Eira")) continue;
        const FVector Goal=FjordXY(Person);
        Present.Add(Id);
        FResident& P=People.FindOrAdd(Id);
        if(!P.Body) AddResident(P,Model,Goal);
        P.Name=Person->GetStringField(TEXT("name"));
        P.Task=Person->GetStringField(TEXT("task"));
        P.Memory=Person->GetStringField(TEXT("memory"));
        if(!Person->TryGetStringField(TEXT("thought"),P.Thought))P.Thought.Reset();
        if(!Person->TryGetStringField(TEXT("biography"),P.Biography))P.Biography.Reset();
        P.Thought.TrimStartAndEndInline();
        FString Utterance;
        if(Person->TryGetStringField(TEXT("speech"),Utterance)&&!Utterance.IsEmpty())
            P.Thought=TEXT("说 · ")+Utterance;
        else if(!P.Thought.IsEmpty())P.Thought=TEXT("想 · ")+P.Thought;
        P.Biography.TrimStartAndEndInline();
        P.PoseTime=-1.;
        Person->TryGetNumberField(TEXT("progress"),P.PoseTime);
        P.Blessed=Person->GetBoolField(TEXT("active"));
        const bool bWasTimed=P.bTimed;
        P.bTimed=false;
        Person->TryGetBoolField(TEXT("timed"),P.bTimed);
        P.Partner.Reset();
        Person->TryGetStringField(TEXT("partner"),P.Partner);
        const bool bPaired=P.bTimed&&!P.Partner.IsEmpty();
        const FVector Movement=Goal-P.Goal;
        const TSharedPtr<FJsonObject>* Looking=nullptr;
        if(!bPaired&&Movement.SizeSquared2D()>.09) P.Heading=Movement.Rotation().Yaw;
        else if(Person->TryGetObjectField(TEXT("look"),Looking)&&Looking&&Looking->IsValid()){
            const FVector LookDelta=FjordXY(*Looking)-Goal;
            if(LookDelta.SizeSquared2D()>25.)P.Heading=LookDelta.Rotation().Yaw;
        }
        else if(Clip==TEXT("Draw")) P.Heading=(Source-Goal).Rotation().Yaw;
        double Lead=0.;
        if(!bPaired&&Movement.SizeSquared2D()>.09&&Person->TryGetNumberField(TEXT("lead"),Lead) && Lead>0. && Person->TryGetObjectField(TEXT("ahead"),Looking)&&Looking&&Looking->IsValid())
        {
            const float Ahead=(FjordXY(*Looking)-Goal).Rotation().Yaw;
            P.Heading+=FMath::Clamp(FMath::FindDeltaAngleDegrees(P.Heading,Ahead),-115.f,115.f)*.23f*static_cast<float>(Lead);
        }
        P.Goal=Goal;
        const bool bNewClip=P.Clip!=Clip;
        if(bNewClip)
        {
            P.Clip=Clip;
            P.DrawTime=0.f;
            P.Duration=0.f;
            auto* Sequence=Cast<UAnimSequence>(Asset(Model,TEXT("A_")+Model+TEXT("_")+Clip,UAnimSequence::StaticClass()));
            if(Sequence)
            {
                P.Duration=Sequence->GetPlayLength();
                P.Body->PlayAnimation(Sequence,!P.bTimed&&Clip!=TEXT("Bless")&&Clip!=TEXT("Draw"));
                if(Clip==TEXT("Idle") || Clip==TEXT("Work")) P.Body->SetPosition((GetTypeHash(Id)%87)*.01f,false);
            }
        }
        if(P.bTimed&&P.Duration>0.f)
        {
            const float Previous=P.DrawPhase;
            P.PoseTime=FMath::Clamp(Person->GetNumberField(TEXT("phase")),0.,.9999);
            P.DrawPhase=static_cast<float>(P.PoseTime*P.Duration);
            P.Body->SetPlayRate(0.f);
            // Never interpolate backwards through a completed stroke or
            // fast-forward from rest when a peer first enters view mid-beat.
            if(bNewClip||!bWasTimed||P.DrawPhase+.001f<Previous){
                P.DrawTime=P.DrawPhase;
                P.Body->SetPosition(P.DrawTime,false);
            }
        }
        else if(P.PoseTime>=0.)
        {
            const double Duration=Clip==TEXT("Flinch")?1.8:Clip==TEXT("Salute")?2.8:2.6;
            P.DrawPhase=static_cast<float>(P.PoseTime*Duration);
            P.Body->SetPlayRate(0.f);
        }
        else if(Clip==TEXT("Draw"))
        {
            P.Body->SetPlayRate(0.f);
            P.DrawPhase=static_cast<float>(Person->GetNumberField(TEXT("phase")))*2.8f;
        }
        if(P.Prop!=Prop)
        {
            P.Prop=Prop;
            P.Item->SetVisibility(!Prop.IsEmpty());
            P.Item->SetRelativeScale3D(Prop==TEXT("basket")?FVector(.68):FVector(1));
            if(!Prop.IsEmpty())
                P.Item->SetStaticMesh(Cast<UStaticMesh>(Asset(TEXT("Camp"),TEXT("SM_")+Prop,UStaticMesh::StaticClass())));
        }
        P.Fill->SetVisibility(Prop==TEXT("bucket") && Person->GetBoolField(TEXT("filled")));
        const bool bGift=bPaired&&Clip==TEXT("Offer")&&Person->GetStringField(TEXT("atom"))==TEXT("give");
        if(bGift){
            const bool bWater=Person->GetStringField(TEXT("material"))==TEXT("water");
            const FString Container=bWater?TEXT("bucket"):TEXT("basket");
            if(!P.Transfer)P.Transfer=Scenery(Container,FVector::ZeroVector,.32f);
            else if(P.bWaterGift!=bWater)
                P.Transfer->SetStaticMesh(Cast<UStaticMesh>(Asset(TEXT("Camp"),TEXT("SM_")+Container,UStaticMesh::StaticClass())));
            P.bWaterGift=bWater;
        }
        if(P.Transfer)P.Transfer->SetVisibility(bGift);
    }
    for(auto It=People.CreateIterator();It;++It)
    {
        if(Present.Contains(It.Key()))continue;
        It.Value().Fill->DestroyComponent();
        if(It.Value().Transfer)It.Value().Transfer->DestroyComponent();
        It.Value().Item->DestroyComponent();
        It.Value().Body->DestroyComponent();
        It.RemoveCurrent();
    }
}

void AFjordPawn::Paint()
{
    if(!Status.IsValid())return;
    const FString& Focus=bHeld?Holding:(People.Contains(Hover)?Hover:Selected);
    const FResident* P=People.Find(Focus);
    const FString& Prop=bHeld?Holding:Hover;
    // Reuse the field book rather than placing labels above moving heads.
    // The usual activity line and controls stay visible during inspection.
    const bool Inspect=P&&!bHeld&&!bPending&&!bBusy&&!bGlobe&&!bFailed&&!bTalking&&!bWait&&
        PowerMode.IsEmpty()&&!ObjectNames.Contains(Prop)&&(!P->Thought.IsEmpty()||!P->Biography.IsEmpty());
    static const FString NoProfile;
    const FString& Feeling=Inspect?P->Thought:NoProfile;
    const FString& Life=Inspect?P->Biography:NoProfile;
    if(Feeling!=ShownFeeling||Life!=ShownLife)
    {
        ShownFeeling=Feeling;
        ShownLife=Life;
        LineOfDay->SetVisibility(Inspect?EVisibility::Collapsed:EVisibility::Visible);
        FeelingLine->SetVisibility(Feeling.IsEmpty()?EVisibility::Collapsed:EVisibility::Visible);
        LifeLine->SetVisibility(Life.IsEmpty()?EVisibility::Collapsed:EVisibility::Visible);
        if(!Feeling.IsEmpty())FeelingLine->SetText(FText::FromString(TEXT("「")+Feeling+TEXT("」")));
        if(!Life.IsEmpty())LifeLine->SetText(FText::FromString(Life));
    }
    const FString Target=bGlobe?FString(bDesktop?TEXT("霜湾行星    A / D 旋转"):TEXT("霜湾行星    双握旋转缩放")):
        !PowerMode.IsEmpty()?FString(PowerMode==TEXT("ring")?TEXT("祝福范围"):PowerMode==TEXT("bloom")?TEXT("丰收范围"):PowerMode==TEXT("gale")?TEXT("顺风范围"):PowerMode==TEXT("rain")?TEXT("降雨落点"):TEXT("雷击落点")):
        ObjectNames.Contains(Prop)?ObjectNames[Prop]:(P?P->Name+TEXT("   ")+P->Task:FString(TEXT("选择族人或物资")));
    const FString Notice=bFailed?TEXT("聚落连接中断，正在重试"):Note;
    const FString Keys=bPending?(bDesktop?TEXT("E 确认  Q 撤销"):TEXT("A 确认  B 撤销")):
        bHeld?(bDesktop?TEXT("拖动中"):TEXT("右手提起")):
        !PowerMode.IsEmpty()?(bDesktop?TEXT("Q 取消"):TEXT("B 取消")):
        (bDesktop?TEXT("M 轮盘 · 中心设置模型   V 说话"):TEXT("长握左握把开轮盘 · 中心设置模型"));
    FString Help=Notice;
    if(bDesktop && Notice.StartsWith(TEXT("A 预览"))) Help=TEXT("E 预览赐福    F 取水    G 捡枝");
    if(bDesktop && Notice.StartsWith(TEXT("指向族人"))) Help=TEXT("点击族人或按 Tab 选择");
    if(!bPending&&!bFailed&&!Tip.IsEmpty())Help=Tip;
    else if(!bPending&&!bFailed&&!bBusy&&!bGlobe&&!Inspect&&!News.IsEmpty()&&!bHeld&&PowerMode.IsEmpty())Help=News;
    else if(!bPending&&!bFailed&&!bBusy&&!bGlobe&&EventLife>0&&SpellAge>1.4f)Help=EventLine;
    else if(!bPending&&!bFailed&&!bBusy&&!bGlobe&&!Selected.IsEmpty()&&P&&!P->Memory.IsEmpty()&&SpellAge>2.8f&&!bHeld)Help=TEXT("「")+P->Memory+TEXT("」");
    else if(!bPending&&!bFailed&&bShowOffer)Help=bDesktop?TEXT("有新的供品 · 按 M 打开神迹轮盘"):TEXT("有新的供品 · 长按左握打开神迹轮盘");
    const FString Legend=Inspect?FString():FString::Printf(TEXT("第 %d 日    神阶 %d    神力 %d/%d    石泉 %d%%    %s"),
        Day,GodRank,Power,GodCap,WaterLevel,SimRate==0?TEXT("暂停"):(SimRate>1?TEXT("×5"):TEXT("×1")));
    const FString Hint=(!bFire&&!bGlobe?TEXT("火塘已熄   "):FString())+Target+TEXT("      ·      ")+Keys;
    const FString Line=Legend+Hint+Help;
    if(Line!=LastText)
    {
        LastText=Line;
        LineOfDay->SetText(FText::FromString(Legend));
        Activity->SetText(FText::FromString(Hint));
        Status->SetText(FText::FromString(Inspect&&Help.Len()>25?Help.Left(24)+TEXT("…"):Help.Left(42)));
    }
}
void AFjordPawn::Tick(float Dt)
{
    Super::Tick(Dt);
    if(!Spring || !Eyes)return;
    if(!bAnchored && (InitialDelay-=Dt)<=0)
    {
        Center();
        bAnchored=true;
    }
    #if !UE_BUILD_SHIPPING
    if(bTouchTest)
    {
        Dt=1.f/24.f;
        TestTouch();
        if(TouchFrame==0&&GetWorld()->GetTimeSeconds()>60.f)FPlatformMisc::RequestExit(false);
    }
    #endif
    TimeDebt+=Dt;
    UntilSend-=Dt;
    RequestFrame();
    HandStep(Dt);
    const FResident* Locked=People.Find(Selected);
    FVector AimPoint=Locked?Locked->Goal:FVector::ZeroVector;
    AimPoint*=FMath::Clamp((Zoom-.05f)/.05f,0.f,1.f);
    if(!bHeld&&!bCharge&&!bWait&&!bPreview&&!Buttons.Pairing) FocusPoint=FMath::VInterpTo(FocusPoint,AimPoint,Dt,5.f);
    const FRotator Spin(0,Facing.Yaw+Angle,0);
    const FVector Origin=Anchor+ViewShift-Spin.RotateVector(FocusPoint*Zoom);
    Table->SetWorldTransform(FTransform(Spin,Origin,FVector(Zoom)));
    for(auto& Pair:People)
    {
        FResident& P=Pair.Value;
        auto* Body=P.Body;
        if(bHeld&&Pair.Key==Holding){ Body->SetPlayRate(0.f);continue; }
        const FVector Old=Body->GetRelativeLocation();
        const FVector Position=FMath::Lerp(Old,P.Goal,1.f-FMath::Exp(-13.f*Dt));
        // Both targets have now arrived. Even if the last stride pointed
        // elsewhere, settle onto the same line before extending the palms.
        if(P.bTimed&&!P.Partner.IsEmpty()){
            const FResident* Peer=People.Find(P.Partner);
            if(Peer&&(Peer->Goal-P.Goal).SizeSquared2D()>25.)
                P.Heading=(Peer->Goal-P.Goal).Rotation().Yaw;
        }
        const FRotator Desired(0,P.Heading-P.Offset,0);
        const FRotator Current=Body->GetRelativeRotation();
        const FRotator Eased=FMath::RInterpTo(Current,Desired,Dt,8.f);
        Body->SetRelativeLocationAndRotation(Position,FMath::RInterpConstantTo(Current,Eased,Dt,330.f));
        if(P.Clip!=TEXT("Draw")&&P.PoseTime<0.)
        {
            const bool bTravel=P.Clip==TEXT("Walk") || P.Clip==TEXT("Carry");
            if(bTravel&&P.Duration>0.f){
                // SourceArt gait sweeps +/- .087 heights each side of
                // stance. Carry and Walk share a phase and stop at rest.
                const float Height=(P.Model==TEXT("Eira")?168.f:181.f)*static_cast<float>(Body->GetRelativeScale3D().Z);
                const float Travel=static_cast<float>((Position-Old).Size2D());
                if(SimRate>0&&Travel<Height)
                    P.StridePhase=FMath::Fmod(P.StridePhase+Travel/(.348f*Height),1.f);
                Body->SetPlayRate(0.f);
                Body->SetPosition(P.StridePhase*P.Duration,false);
            }
            else Body->SetPlayRate(SimRate>0?1.f:0.f);
        }
        else if(SimRate>0)
        {
            P.DrawTime=FMath::FInterpTo(P.DrawTime,P.DrawPhase,Dt,P.PoseTime>=0.?28.f:14.f);
            Body->SetPosition(P.DrawTime,false);
        }
        if(!P.Prop.IsEmpty()) P.Item->SetWorldRotation(FRotator(0,Body->GetRelativeRotation().Yaw+Spin.Yaw,0));
        const double Distance=FMath::Max(1.,FVector::Dist(Body->GetComponentLocation(),Eyes->GetComponentLocation()));
        const double Span=Zoom*175./Distance;
        const int32 Lod=Span>.22?1:Span>.075?2:3;
        if(Body->GetForcedLOD()!=Lod) Body->SetForcedLOD(Lod);
    }
    // One visible container, with both pairs of grips sampled after both
    // bodies have moved. At the 121 cm stance the hands meet at phase .50.
    for(auto& Pair:People){
        FResident& P=Pair.Value;
        if(!P.Transfer||!P.Transfer->IsVisible()||P.Duration<=0.f)continue;
        const FResident* Peer=People.Find(P.Partner);
        if(!Peer||Peer->Clip!=TEXT("Receive")||Peer->Partner!=Pair.Key){
            P.Transfer->SetVisibility(false);
            continue;
        }
        auto Palms=[](USkeletalMeshComponent* Rig){
            return (Rig->GetSocketLocation(TEXT("grip_l"))+Rig->GetSocketLocation(TEXT("grip_r")))*.5;
        };
        const float U=FMath::Clamp((P.DrawTime/P.Duration-.44f)/.12f,0.f,1.f);
        const FVector GripCenter=FMath::Lerp(Palms(P.Body),Palms(Peer->Body),U*U*(3.f-2.f*U));
        P.Transfer->SetWorldLocation(GripCenter+Table->GetUpVector()*(3.5f*Zoom));
    }
    EventLife-=Dt;
    AimAtPeople();
    RenderMagic();
    FlushLines();
    Paint();
    #if !UE_BUILD_SHIPPING
    static const bool Probe=FParse::Param(FCommandLine::Get(),TEXT("FjordProbe"));
    if(Probe&&bDesktop)
    {
        // Smoke pass uses a disposable local session. Never drive the user's headset.
        static int32 Stage=0;
        static float Elapsed=0;
        Elapsed+=Dt;
        if(Elapsed>(Stage==0?7.f:Stage==18?.62f:1.f)&&!FScreenshotRequest::IsScreenshotRequested()&&Serial>4)
        {
            Elapsed=0;
            auto Shot=[](const TCHAR* Name){
                const FString Path=FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir()/TEXT("Screenshots")/Name);
                IFileManager::Get().MakeDirectory(*FPaths::GetPath(Path),true);
                FScreenshotRequest::RequestScreenshot(Path,false,false);
            };
            switch(Stage++)
            {
                case 0:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE residents=%d meshes=%d grip=%d"),People.Num(),Assets.Num(),
                        People.Contains(TEXT("A1"))&&People[TEXT("A1")].Body->DoesSocketExist(TEXT("grip_r")));
                    Shot(TEXT("Camp.png"));break;
                case 1:OpenWheel();break;
                case 2:Shot(TEXT("Dial.png"));break;
                case 3:SwitchView();break;
                case 4:Shot(TEXT("World.png"));break;
                case 5:SwitchView();Order(TEXT("grab"),TEXT("wood"));break;
                case 6:Order(TEXT("drop"),TEXT("wood"),FPath{FVector2D(-52,52)});break;
                case 7:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE drop %s"),*Note);
                    Order(TEXT("rain"),FString(),FPath{FVector2D(775,645)});break;
                case 8:if(bPreview){ThrowFrom=Eyes->GetComponentLocation();Accept();}break;
                case 9:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE rain %s"),*Note);
                    Shot(TEXT("Rain.png"));break;
                case 10:Order(TEXT("ring"),FString(),FPath{FVector2D(-700,-600),FVector2D(-700,700),FVector2D(580,700),FVector2D(580,-600)});break;
                case 11:if(bPreview)Accept();break;
                case 12:UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE bless %s"),*Note);Shot(TEXT("Grace.png"));break;
                case 13:Order(TEXT("select"),TEXT("A1"));Zoom=.176f;break;
                case 14:Shot(TEXT("Resident.png"));break;
                case 15:
                    Zoom=.048f;SelectBolt();bHasPoint=true;Landing=FVector(-347,715,0);Pick();break;
                case 16:
                    bHasPoint=true;Landing=FVector(-347,715,0);TriggerUp();break;
                case 17:if(bPreview)Accept();break;
                case 18:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE bolt %s"),*Note);Shot(TEXT("Bolt.png"));break;
                case 19:Hover=TEXT("A1");Lift();break;
                case 20:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE held=%d"),bHandVisible);
                    bHasPoint=true;Landing=FVector(-210,410,0);Drop();break;
                case 21:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE move %s"),*Note);Shot(TEXT("Village.png"));break;
                case 22:OpenWheel();Choose(4);break;
                case 23:Shot(TEXT("Powers.png"));break;
                case 24:Choose(4);break;
                case 25:Shot(TEXT("Council.png"));break;
                case 26:Choose(7);Choose(1);break;
                case 27:
                    if(Rest.Contains(TEXT("berries"))){bHasPoint=true;Landing=Rest[TEXT("berries")];Pick();}
                    break;
                case 28:bHasPoint=true;Landing=Rest.FindRef(TEXT("berries"));TriggerUp();break;
                case 29:if(bPreview)Accept();break;
                case 30:
                    UE_LOG(LogTemp,Display,TEXT("FJORD_PROBE bloom applied=%d %s"),!bPreview&&PlayFx==TEXT("bloom"),*Note);
                    Shot(TEXT("Bloom.png"));break;
                default: FPlatformMisc::RequestExit(false);break;
            }
        }
        if(Elapsed>30.f) FPlatformMisc::RequestExit(false);
    }
    #endif
}
