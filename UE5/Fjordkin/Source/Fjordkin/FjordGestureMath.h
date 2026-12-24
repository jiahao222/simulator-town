#pragma once
#include <cmath>

// Side-effect free math shared with the controller tests. Centimetres and degrees.
namespace FjordGesture
{
    constexpr double Pi=3.14159265358979323846;
    constexpr double HoldSeconds=.28, Threshold=.024, MaxRadius=1120.;
    inline double Limit(double v,double lo,double hi) {return v<lo?lo:v>hi?hi:v;}
    inline double Scale(double base,double span,double reference)
    {
        return Limit(base*span/Limit(reference,8.,300.),.009,.32);
    }
    inline double DeltaYaw(double oldX,double oldY,double x,double y)
    {
        if(oldX*oldX+oldY*oldY<25. || x*x+y*y<25.)return 0.;
        return std::atan2(oldX*y-oldY*x,oldX*x+oldY*y)*180./Pi;
    }
    inline bool Globe(bool active,double scale)
    {
        return scale<(active?.029:Threshold);
    }
    inline int Slot(double right,double up)
    {
        const double r=right*right+up*up;
        if(r<5.6*5.6 || r>18.8*18.8)return -1;
        return static_cast<int>(std::floor(std::atan2(right,up)*4./Pi+8.5))%8;
    }
    inline double Arc(double seconds)
    {
        const double u=Limit(seconds/.36,0.,1.);
        return 4.*u*(1.-u);
    }
    inline bool OnLand(double x,double y)
    {
        return std::isfinite(x)&&std::isfinite(y)&&x*x+y*y<=MaxRadius*MaxRadius;
    }
    // Chord takes priority and consumes BOTH releases, regardless of release order.
    struct Grips
    {
        enum class Action { Idle, Pair, Pause, Think, Lift, Wheel, Drop, Unpair };
        bool L=false,R=false,UsedL=false,UsedR=false,Pairing=false,Carrying=false;
        double LeftAge=0,RightAge=0;
        Action Down(bool left)
        {
            if(left){L=true;UsedL=false;LeftAge=0;}
            else {R=true;UsedR=false;RightAge=0;}
            if(L&&R&&!Pairing&&!Carrying && !(left?UsedR:UsedL))
            {
                Pairing=UsedL=UsedR=true;
                return Action::Pair;
            }
            return Action::Idle;
        }
        Action Tick(double dt)
        {
            LeftAge+=dt;RightAge+=dt;
            if(!L&&!R)return Action::Idle;
            if(L&&!UsedL&&LeftAge>=HoldSeconds){UsedL=true;return Action::Wheel;}
            if(R&&!UsedR&&RightAge>=HoldSeconds){UsedR=true;Carrying=true;return Action::Lift;}
            return Action::Idle;
        }
        Action Up(bool left)
        {
            if(left?!L:!R)return Action::Idle;
            if(left)L=false;else R=false;
            if(Pairing){Pairing=false;return Action::Unpair;}
            if(!left&&Carrying){Carrying=false;return Action::Drop;}
            if(left?UsedL:UsedR)return Action::Idle;
            return left?Action::Pause:Action::Think;
        }
        void Cancel(){*this=Grips{};}
    };
}
