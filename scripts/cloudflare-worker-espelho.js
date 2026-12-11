/**
 * Cópia do Cloudflare Worker "freshchat-webhookn2apoio" (conta do Marcos) como está no ar
 * durante o período de comparação com o painel novo.
 *
 *   - POST sem ?tipo (Freshchat, pedido de apoio): vai para o Apps Script, como sempre, e uma cópia
 *     segue em segundo plano para o painel novo (?tipo=apoio).
 *   - POST ?tipo=resposta (reenviado pelo Apps Script, função espelharRespostaPainelNovo_):
 *     vai só para o painel novo, nunca de volta para a planilha.
 *
 * Variáveis do Worker: PAINEL_NOVO_URL (texto) e PAINEL_NOVO_TOKEN (secret = WEBHOOK_TOKEN do Railway).
 * Ao desligar a planilha: aponte o Worker só para o painel novo e remova espelharRespostaPainelNovo_.
 */
export default {
  async fetch(request, env, ctx) {
    if (request.method === "POST") {
      try {
        const payload = await request.json();

        // Respostas reenviadas pelo Apps Script (?tipo=resposta): vao so para o painel novo, nunca de volta para a planilha.
        if (new URL(request.url).searchParams.get("tipo") === "resposta") {
          if (env.PAINEL_NOVO_URL && env.PAINEL_NOVO_TOKEN) {
            ctx.waitUntil(
              fetch(env.PAINEL_NOVO_URL + "?tipo=resposta", {
                method: "POST",
                body: JSON.stringify(payload),
                headers: { "Content-Type": "application/json", "x-webhook-token": env.PAINEL_NOVO_TOKEN }
              }).then(r => r.text()).then(t => console.log("painel novo (resposta):", t)).catch(e => console.log("painel novo falhou:", String(e)))
            );
          }
          return new Response("Ok: resposta repassada", { status: 200 });
        }

        // Copia para o painel novo (Railway), em segundo plano. Nao muda a resposta abaixo.
        if (env.PAINEL_NOVO_URL && env.PAINEL_NOVO_TOKEN) {
          ctx.waitUntil(
            fetch(env.PAINEL_NOVO_URL + "?tipo=apoio", {
              method: "POST",
              body: JSON.stringify(payload),
              headers: { "Content-Type": "application/json", "x-webhook-token": env.PAINEL_NOVO_TOKEN }
            }).then(r => r.text()).then(t => console.log("painel novo:", t)).catch(e => console.log("painel novo falhou:", String(e)))
          );
        }

        // A URL deve ficar dentro das aspas, assim:
        const URL_DO_GOOGLE_SHEETS = "https://script.google.com/macros/s/<implantação do Apps Script>/exec?tipo=apoio";

        // Reencaminha os dados para o Google Sheets
        const resposta = await fetch(URL_DO_GOOGLE_SHEETS, {
          method: "POST",
          body: JSON.stringify(payload),
          headers: {
            "Content-Type": "application/json"
          }
        });

        return new Response("Dados enviados para o Google Sheets!", { status: 200 });
      } catch (error) {
        return new Response("Erro ao processar", { status: 400 });
      }
    }

    return new Response("Apenas POST é permitido.", { status: 405 });
  }
};
