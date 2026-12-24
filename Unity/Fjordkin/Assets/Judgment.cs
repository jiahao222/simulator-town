using System;
using System.Collections;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
namespace Fjordkin {
public sealed partial class FjordGame {
    void SetupJudgment(){
        wish=Environment.GetEnvironmentVariable("FJORD_ORACLE");
        var url=Environment.GetEnvironmentVariable("FJORD_DECISION_URL");
        if(!Uri.TryCreate(url,UriKind.Absolute,out var u)||u.UserInfo!=""||u.Query!=""||u.Fragment!="")return;
        var local=u.IsLoopback;
        if(IPAddress.TryParse(u.Host,out var address)){
            var b=address.GetAddressBytes();
            local|=b.Length==4&&(b[0]==10||(b[0]==192&&b[1]==168)||(b[0]==172&&b[1]>=16&&b[1]<=31));
        }
        if(u.Scheme!="https"&&!(local&&u.Scheme=="http"))return;
        string path=u.AbsolutePath.TrimEnd('/');
        if(path!=""&&path!="/v1"&&path!="/v1/decisions")return;
        judgeUri=new Uri(u,"/v1/decisions");
        judgeKey=Environment.GetEnvironmentVariable("FJORD_DECISION_KEY");
        judgeModel=Environment.GetEnvironmentVariable("FJORD_DECISION_MODEL")??"subq-snap-preview";
    }
    // Keep the LAN decision service and chat credentials strictly separate.
    async Task<string> Decide(string json,CancellationToken token){
        if(judgeUri==null)return "";
        try{
            using(var handler=new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false,UseProxy=false})
            using(var http=new HttpClient(handler){MaxResponseContentBufferSize=65536})
            using(var req=new HttpRequestMessage(HttpMethod.Post,judgeUri)){
                req.Content=new StringContent(json,Encoding.UTF8,"application/json");
                if(!string.IsNullOrEmpty(judgeKey))req.Headers.Add("Authorization","Bearer "+judgeKey);
                using(var reply=await http.SendAsync(req,token).ConfigureAwait(false)){
                    if(!reply.IsSuccessStatusCode)return "";
                    return await reply.Content.ReadAsStringAsync().ConfigureAwait(false);
                }
            }
        }catch(Exception){return "";}
    }
    IEnumerator AskJudgment(Call call){
        using(var cancel=new CancellationTokenSource(4500)){
            var task=Decide(call.body,cancel.Token);
            while(!task.IsCompleted){
                if(!F.busy||nonce!=call.id){cancel.Cancel();yield break;}
                yield return null;
            }
            if(!F.busy||nonce!=call.id)yield break;
            Apply(game.Step(replyId:call.id,reply:task.Result));
            Apply(game.Step());
            ui.Tell(F.message);
        }
    }
}
}
