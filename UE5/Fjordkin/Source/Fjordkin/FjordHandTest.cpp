#include "FjordPawn.h"
#include "Camera/CameraComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "MotionControllerComponent.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"
#include "UnrealClient.h"

bool AFjordPawn::Tracked(UMotionControllerComponent* Source) const
{
    return bTouchTest || Source->IsTracked();
}

#if !UE_BUILD_SHIPPING
// Rehearse the two motion sources and button edges against the real pawn and the local world.
// This opt-in test is only available with -nohmd. It never drives hardware or calls the planner.
void AFjordPawn::TestTouch()
{
    if(!bAnchored||Serial<49||People.Num()<8||!People.Contains(TEXT("A1")))return;
    if(FScreenshotRequest::IsScreenshotRequested())return;
    const int32 N=TouchFrame++;
    if(N>=1368)
    {
        UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH complete frames=%d"),N);
        FPlatformMisc::RequestExit(false);
        return;
    }
    auto Blend=[N](int Start, int End){return FMath::SmoothStep(0.,1.,(N-Start)/double(End-Start));};
    const FVector Eye=Eyes->GetComponentLocation();
    FVector L=Eye+Facing.RotateVector(FVector(33,-19,-16)),R=Eye+Facing.RotateVector(FVector(33,19,-16));
    if(N<=121)
    {
        const double S=Blend(12,46)-Blend(81,111);
        const double Turn=(Blend(38,77)-Blend(77,114))*1.19;
        const FVector Side=Facing.RotateVector(FVector(-sin(Turn),cos(Turn),0))*(19.-12.5*S);
        const FVector C=Eye+Facing.RotateVector(FVector(33.,0.,-16.));
        L=C-Side;R=C+Side;
    }
    if(N>121)R+=FVector(0,0,5.*(Blend(145,158)-Blend(162,180)+Blend(208,223)-Blend(234,251)));
    PalmL->SetWorldLocation(L);
    PalmR->SetWorldLocation(R);
    auto Ground=[this](double X,double Y,double Z=0.){return Table->GetComponentTransform().TransformPosition(FVector(X,Y,Z));};
    FVector Point=Ground(-52,52,16);
    if(N<122)Point=bGlobe?Globe->GetComponentLocation():Point;
    if(N>=122&&N<=181)
    {
        const FVector Bundle=Ground(-161,624,32);
        Point=FMath::Lerp(Bundle,Ground(-52,52),Blend(146,175));
    }
    if(N>=192&&N<=253)
    {
        const auto& Person=People[TEXT("A1")];
        const FVector AimPerson=Table->GetComponentTransform().TransformPosition(Person.Goal+FVector(0,0,95));
        Point=FMath::Lerp(AimPerson,Ground(-210,410),Blend(213,244));
    }
    int Slot=-1;
    int Time=0;
    if(N>=265&&N<676)
    {
        Slot=N<395?0:N<517?1:2;
        const int Base=Slot==0?265:Slot==1?395:517;
        Time=N-Base;
        if(bMenu)
        {
            const double A=Slot*UE_DOUBLE_PI/4.;
            Point=Wheel->GetComponentTransform().TransformPosition(FVector(.87,-11.22*sin(A),11.22*cos(A)));
        }
        else if(Slot==0)Point=Ground(775,645);
        else if(Slot==1)Point=Ground(-347,715);
        else
        {
            const double A=6.21*Blend(Base+44,Base+91);
            Point=Ground(-20.+620.*cos(A),654.*sin(A));
        }
    }
    if(N>=676&&N<765)
    {
        Point=FMath::Lerp(Spring->GetComponentLocation(),Ground(-52,52),Blend(705,744));
    }
    if(N>=766)
    {
        const double Near=Blend(766,837)-Blend(947,1029);
        Zoom=static_cast<float>(.048+.070*Near);
        Point=Ground(-370,683);
    }
    if(N>=1040)
    {
        if(bMenu)
        {
            const int Index=N<1076||N>=1220?4:1;
            const double A=Index*UE_DOUBLE_PI/4.;
            Point=Wheel->GetComponentTransform().TransformPosition(FVector(.87,-11.22*sin(A),11.22*cos(A)));
        }
        else Point=Ground(-551,-702);
    }
    Aim->SetWorldLocationAndRotation(R,(Point-R).Rotation());
    if(N==1040||N==1220)LDown();
    if(N==1051||N==1231)LUp();
    if(N==1071||N==1105||N==1250||N==1282){Pick();TriggerUp();}
    if(N==1119)Pick();
    if(N==1144)TriggerUp();
    if(N==1165&&bPreview)Accept();
    if(N==1198)UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH harvest=%d"),!bPreview&&PlayFx==TEXT("bloom"));
    if(N==1330)UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH council=%d"),bMenu?WheelPage:-1);
    if(N==689)RDown();
    if(N==701)UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH scoop=%s"),*Holding);
    if(N==752)RUp();
    if(N==771||N==1026)
        UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH hearth=%d fire=%d info=%s"),N,bFire,*EventLine);
    if(N==3){LDown();RDown();}
    if(N==117){LUp();RUp();}
    if(N==130||N==198)RDown();
    if(N==180||N==251)RUp();
    if(N==68||N==119||N==143||N==211)
        UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH t=%d planet=%d held=%s"),N,bGlobe,*Holding);
    if(Slot>=0)
    {
        if(Time==0)LDown();
        if(Time==11)LUp();
        if(Time==33)
        {
            UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH menu=%d target=%d"),HoverSlot,Slot);
            Pick();TriggerUp();
        }
        const int End=Slot==2?94:68;
        if(Time==43)Pick();
        if(Time==End)TriggerUp();
        if(Time==End+17)
        {
            UE_LOG(LogTemp,Display,TEXT("FJORD_TOUCH preview=%d vertices=%d"),bPreview,Trace.Num());
            if(bPreview)Accept();
        }
    }
    const auto Dir=FPaths::ConvertRelativePathToFull(FPaths::ProjectIntermediateDir()/TEXT("TouchTrace"));
    if(N==0)IFileManager::Get().MakeDirectory(*Dir,true);
    FScreenshotRequest::RequestScreenshot(Dir/FString::Printf(TEXT("%04d.png"),N),false,false);
}
#endif
