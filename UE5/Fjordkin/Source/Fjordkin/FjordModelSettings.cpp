#include "FjordPawn.h"

#include "Dom/JsonObject.h"
#include "Misc/ConfigCacheIni.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Text/STextBlock.h"

namespace
{
    constexpr const TCHAR* ModelSections[]={TEXT("Fjordkin.DeepSeek"),TEXT("Fjordkin.Decision")};
    constexpr const TCHAR* ModelVerbs[]={TEXT("ai-settings"),TEXT("decision-settings")};
    constexpr const TCHAR* ChannelNames[]={TEXT("DeepSeek"),TEXT("快速判断")};
    constexpr const TCHAR* FrequencyIds[]={TEXT("high"),TEXT("medium"),TEXT("low"),TEXT("custom")};
    constexpr const TCHAR* FrequencyNames[]={TEXT("高频"),TEXT("中档"),TEXT("低频"),TEXT("自定义")};
    constexpr const TCHAR* GroupNames[]={
        TEXT("协商"),TEXT("危机"),TEXT("建造"),TEXT("聚落"),
        TEXT("日常"),TEXT("传承"),TEXT("信仰"),TEXT("秩序")};
    constexpr const TCHAR* ModelEvents[]={
        TEXT("提议回应"),TEXT("互助履约"),TEXT("争执和解"),TEXT("分工议事"),
        TEXT("气候灾害"),TEXT("伤病照料"),TEXT("敌袭防御"),TEXT("避险迁移"),
        TEXT("营建工程"),TEXT("工具材料"),TEXT("科研试作"),TEXT("造船航行"),
        TEXT("食物饮水"),TEXT("采集搬运"),TEXT("储藏分配"),TEXT("聚落发展"),
        TEXT("饮食休息"),TEXT("情绪性格"),TEXT("交友亲密"),TEXT("娱乐舞蹈"),
        TEXT("家庭生育"),TEXT("抚育教育"),TEXT("传授记忆"),TEXT("来访交流"),
        TEXT("祭品献祭"),TEXT("祈愿信念"),TEXT("质疑抗拒"),TEXT("神谕神迹"),
        TEXT("习俗规则"),TEXT("交换借还"),TEXT("氏族关系"),TEXT("信任声望")};
    static_assert(UE_ARRAY_COUNT(ModelEvents)==32);
    constexpr const TCHAR* LevelNames[]={TEXT("关"),TEXT("低"),TEXT("中"),TEXT("高")};
    const FLinearColor ModelNormal(.63f,.77f,.78f),ModelActive(.28f,1.f,.84f),ModelOff(.93f,.63f,.46f);

    int32 FrequencyIndex(const FString& Mode)
    {
        for(int32 I=0;I<4;I++)if(Mode==FrequencyIds[I])return I;
        return INDEX_NONE;
    }

    bool ValidLevels(const FString& Levels)
    {
        if(Levels.Len()!=32)return false;
        for(int32 I=0;I<32;I++)if(Levels[I]<TEXT('0')||Levels[I]>TEXT('3'))return false;
        return true;
    }

    FString ExpandModelMask(int32 Mask)
    {
        FString Levels;
        for(int32 I=0;I<8;I++)Levels+=((Mask&(1<<I))?TEXT("3333"):TEXT("0000"));
        return Levels;
    }

    int32 CompatibleMask(const FString& Levels)
    {
        int32 Mask=0;
        for(int32 I=0;I<32;I++)if(Levels[I]!=TEXT('0'))Mask|=1<<(I/4);
        return Mask;
    }
}

void AFjordPawn::LoadModelSettings()
{
    if(!GConfig)return;
    for(int32 C=0;C<2;C++)
    {
        auto& Pref=ModelPreferences[C];
        FString Mode,Levels;
        const TCHAR* Section=ModelSections[C];
        if(GConfig->GetString(Section,TEXT("Mode"),Mode,GGameUserSettingsIni)&&FrequencyIndex(Mode)!=INDEX_NONE)
            Pref.Mode=Mode;
        int32 Mask=255;
        const bool Legacy=C==0&&GConfig->GetInt(Section,TEXT("CustomMask"),Mask,GGameUserSettingsIni)&&Mask>=0&&Mask<=255;
        const bool Fine=GConfig->GetString(Section,TEXT("EventLevels"),Levels,GGameUserSettingsIni)&&ValidLevels(Levels);
        if(Fine)Pref.Levels=Levels;
        else if(Legacy)Pref.Levels=ExpandModelMask(Mask);
        if(Pref.Mode==TEXT("medium"))continue;
        FString Id=Pref.Mode;
        if(Pref.Mode==TEXT("custom"))
            Id=Legacy&&!Fine?FString::Printf(TEXT("custom:%d"),Mask):TEXT("events:")+Pref.Levels;
        Order(ModelVerbs[C],Id);
    }
}

void AFjordPawn::SetModelSettings(const FString& Mode,const FString& Levels)
{
    auto& Pref=ModelPreferences[ModelChannel];
    if(Mode==Pref.Mode&&Levels==Pref.Levels)return;
    Pref.Mode=Mode;
    Pref.Levels=Levels;
    Order(ModelVerbs[ModelChannel],Mode==TEXT("custom")?TEXT("events:")+Levels:Mode);
    if(GConfig)
    {
        const TCHAR* Section=ModelSections[ModelChannel];
        GConfig->SetString(Section,TEXT("Mode"),*Mode,GGameUserSettingsIni);
        GConfig->SetString(Section,TEXT("EventLevels"),*Levels,GGameUserSettingsIni);
        GConfig->SetInt(Section,TEXT("CustomMask"),CompatibleMask(Levels),GGameUserSettingsIni);
        GConfig->Flush(false,GGameUserSettingsIni);
    }
}

void AFjordPawn::ReadModelSettings(const TSharedPtr<FJsonObject>& Frame)
{
    const TSharedPtr<FJsonObject>* Info=nullptr;
    if(!Frame->TryGetObjectField(TEXT("ai"),Info)||!Info||!Info->IsValid())return;
    for(int32 C=0;C<2;C++)
    {
        auto& Pref=ModelPreferences[C];
        Pref.bReported=(*Info)->TryGetBoolField(C?TEXT("decisionEnabled"):TEXT("deepseek"),Pref.bConfigured);
        if(!C&&!Pref.bReported)Pref.bReported=(*Info)->TryGetBoolField(TEXT("enabled"),Pref.bConfigured);
        // An older acknowledgement must not overwrite a newer edit on this channel.
        if(Orders.ContainsByPredicate([C](const FOrder& Item){return Item.Verb==ModelVerbs[C];}))continue;
        FString Mode;
        if(!(*Info)->TryGetStringField(C?TEXT("decisionMode"):TEXT("mode"),Mode)||FrequencyIndex(Mode)==INDEX_NONE)continue;
        // Preset levels describe the running policy, not the user's saved custom values.
        if(Mode==TEXT("custom"))
        {
            FString Levels;
            if((*Info)->TryGetStringField(C?TEXT("decisionLevels"):TEXT("levels"),Levels)&&ValidLevels(Levels))
                Pref.Levels=Levels;
            else
            {
                int32 Mask=0;
                if(!(*Info)->TryGetNumberField(C?TEXT("decisionMask"):TEXT("mask"),Mask)||Mask<0||Mask>255)continue;
                Pref.Levels=ExpandModelMask(Mask);
            }
        }
        Pref.Mode=Mode;
    }
}

void AFjordPawn::WheelCaption(int32 Slot,const FString& Title,const FString& Detail)
{
    const FString Caption=Title+TEXT("\n")+Detail;
    if(Captions[Slot]==Caption)return;
    Captions[Slot]=Caption;
    if(Slot!=8)Labels[Slot]->SetFont(FCoreStyle::GetDefaultFontStyle("Bold",Title.Len()>4?43:Title.Len()==4?54:60));
    Labels[Slot]->SetText(FText::FromString(Title));
    Details[Slot]->SetText(FText::FromString(Detail));
}

bool AFjordPawn::ModelSlotEnabled(int32 Slot) const
{
    if(Slot<0||Slot>8)return false;
    if(Slot==8)return true;
    if(ModelPage==EModelPage::Channels)return Slot==2||Slot==6;
    if(ModelPage==EModelPage::Frequency)return Slot%2==0||Slot==1||Slot==5;
    if(ModelPage==EModelPage::Events)return Slot%2==0;
    return true;
}

void AFjordPawn::RefreshModelSettings()
{
    if(ModelPage==EModelPage::Closed)
    {
        WheelCaption(8,TEXT("模型设置"),FString::Printf(TEXT("判断 · %s\n生成 · %s"),
            FrequencyNames[FrequencyIndex(ModelPreferences[1].Mode)],FrequencyNames[FrequencyIndex(ModelPreferences[0].Mode)]));
        return;
    }
    for(int32 I=0;I<8;I++)
    {
        if(!ModelSlotEnabled(I))WheelCaption(I,TEXT(""),TEXT(""));
    }
    if(ModelPage==EModelPage::Channels)
    {
        WheelCaption(8,TEXT("选择模型"),TEXT("两套独立设置\n点此返回"));
        for(int32 C=0;C<2;C++)
        {
            const auto& Channel=ModelPreferences[C];
            const TCHAR* State=!Channel.bReported?TEXT("待连"):Channel.bConfigured?TEXT("就绪"):TEXT("未配");
            const int32 Slot=C?6:2;
            WheelCaption(Slot,ChannelNames[C],FString::Printf(TEXT("%s·%s"),FrequencyNames[FrequencyIndex(Channel.Mode)],State));
            Details[Slot]->SetColorAndOpacity(FSlateColor(Channel.bConfigured?ModelActive:ModelOff));
        }
        return;
    }
    const auto& Pref=ModelPreferences[ModelChannel];
    const TCHAR* Name=ChannelNames[ModelChannel];
    if(ModelPage==EModelPage::Frequency)
    {
        const int32 Active=FrequencyIndex(Pref.Mode);
        WheelCaption(8,Name,FString::Printf(TEXT("当前 · %s\n返回选模型"),FrequencyNames[Active]));
        const TCHAR* Hints[]={TEXT("更频繁"),ModelChannel?TEXT("默认偏积极"):TEXT("默认抽样"),TEXT("减少调用"),TEXT("逐项调整")};
        for(int32 I=0;I<4;I++)
        {
            WheelCaption(I*2,FrequencyNames[I],Hints[I]);
            Details[I*2]->SetColorAndOpacity(FSlateColor(I==Active?ModelActive:ModelNormal));
        }
        WheelCaption(1,TEXT("全开"),TEXT("全部高频"));
        WheelCaption(5,TEXT("全关"),TEXT("全部关闭"));
        Details[1]->SetColorAndOpacity(FSlateColor(ModelActive));
        Details[5]->SetColorAndOpacity(FSlateColor(ModelOff));
        return;
    }
    if(ModelPage==EModelPage::Groups)
    {
        WheelCaption(8,Name,TEXT("选择事件组\n返回频率"));
        for(int32 I=0;I<8;I++)
        {
            FString Summary;
            for(int32 J=0;J<4;J++)Summary+=LevelNames[Pref.Levels[I*4+J]-TEXT('0')];
            WheelCaption(I,GroupNames[I],Summary);
            Details[I]->SetColorAndOpacity(FSlateColor(Summary==TEXT("关关关关")?ModelOff:ModelActive));
        }
        return;
    }
    WheelCaption(8,Name,FString::Printf(TEXT("%s · 点按切换\n关→低→中→高\n返回分组"),GroupNames[ModelGroup]));
    for(int32 I=0;I<4;I++)
    {
        const int32 Index=ModelGroup*4+I,Level=Pref.Levels[Index]-TEXT('0');
        WheelCaption(I*2,ModelEvents[Index],LevelNames[Level]);
        Details[I*2]->SetColorAndOpacity(FSlateColor(Level?ModelActive:ModelOff));
    }
}

void AFjordPawn::ChooseModelSetting(int32 Slot)
{
    if(!ModelSlotEnabled(Slot))return;
    if(Slot==8)
    {
        switch(ModelPage)
        {
            case EModelPage::Closed: ModelPage=EModelPage::Channels;break;
            case EModelPage::Channels:
                for(const auto& Detail:Details)Detail->SetColorAndOpacity(FSlateColor(ModelNormal));
                ModelPage=EModelPage::Closed;break;
            case EModelPage::Frequency: ModelPage=EModelPage::Channels;break;
            case EModelPage::Groups: ModelPage=EModelPage::Frequency;break;
            case EModelPage::Events: ModelPage=EModelPage::Groups;break;
        }
    }
    else if(ModelPage==EModelPage::Channels)
    {
        ModelChannel=Slot==6?1:0;
        ModelPage=EModelPage::Frequency;
    }
    else if(ModelPage==EModelPage::Frequency)
    {
        if(Slot==1||Slot==5)
            SetModelSettings(TEXT("custom"),FString::ChrN(32,Slot==1?TEXT('3'):TEXT('0')));
        else SetModelSettings(FrequencyIds[Slot/2],ModelPreferences[ModelChannel].Levels);
        if(ModelPreferences[ModelChannel].Mode==TEXT("custom"))ModelPage=EModelPage::Groups;
    }
    else if(ModelPage==EModelPage::Groups)
    {
        ModelGroup=Slot;
        ModelPage=EModelPage::Events;
    }
    else if(ModelPage==EModelPage::Events)
    {
        FString Levels=ModelPreferences[ModelChannel].Levels;
        const int32 Index=ModelGroup*4+Slot/2;
        Levels[Index]=Levels[Index]==TEXT('3')?TEXT('0'):static_cast<TCHAR>(Levels[Index]+1);
        SetModelSettings(TEXT("custom"),Levels);
    }
    Haptic(false,.24f);
    RefreshWheel();
}
