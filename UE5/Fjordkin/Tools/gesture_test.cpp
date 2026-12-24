#include "../Source/Fjordkin/FjordGestureMath.h"
#include <cassert>
#include <cstdio>
#include <initializer_list>
using namespace FjordGesture;
int main()
{
    using A=Grips::Action;
    for(int i=0;i<8;i++)assert(Slot(std::sin(i*Pi/4)*11,std::cos(i*Pi/4)*11)==i);
    assert(Slot(0,0)==-1&&Slot(42,0)==-1);
    assert(std::abs(DeltaYaw(-100,1,-100,-1)-1.14587)<.002);
    assert(DeltaYaw(0,0,2,3)==0);
    assert(Scale(.04,50,25)==.08&&Scale(1,30,20)==.32&&Scale(.01,0,0)==.009);
    assert(Globe(false,.02)&&Globe(true,.028)&&!Globe(false,.028)&&!Globe(true,.03));
    assert(OnLand(70,70)&&!OnLand(800,1000)&&!OnLand(NAN,0));
    assert(Arc(0)==0&&Arc(.18)==1&&Arc(.36)==0);
    for(bool first:{true,false})for(bool last:{true,false})
    {
        Grips g;assert(g.Down(first)==A::Idle);g.Tick(.24);
        assert(g.Down(!first)==A::Pair);
        assert(g.Tick(1)==A::Idle);assert(g.Up(last)==A::Unpair);
        assert(g.Tick(.7)==A::Idle);assert(g.Up(!last)==A::Idle);
    }
    Grips g;
    g.Down(true);assert(g.Tick(.27)==A::Idle);assert(g.Up(true)==A::Pause);
    g.Down(false);assert(g.Up(false)==A::Think);
    g.Down(true);assert(g.Tick(.31)==A::Wheel);assert(g.Up(true)==A::Idle);
    g.Down(false);assert(g.Tick(.35)==A::Lift);assert(g.Up(false)==A::Drop);
    g.Down(false);g.Tick(.6);g.Cancel();assert(g.Up(false)==A::Idle);
    std::puts("Both hands, short and long presses, release order, tracking cancellation, planet scale, ray bounds, wheel and throw OK.");
}
