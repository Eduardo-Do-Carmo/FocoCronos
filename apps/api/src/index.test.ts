import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "./index.js";
import { resetStateForTests } from "./store.js";

async function createVerifiedUser(email: string) {
  const registered = await request(app)
    .post("/auth/register")
    .send({ name: "Usuario QA", email, password: "Estudos123" })
    .expect(201);

  const verified = await request(app)
    .post("/auth/verify-email")
    .send({ token: registered.body.verificationTokenDev })
    .expect(200);

  return verified.body.accessToken as string;
}

describe("API principal", () => {
  beforeEach(async () => {
    await resetStateForTests();
  });

  it("bloqueia rota privada sem token e login sem e-mail verificado", async () => {
    await request(app).get("/plans").expect(401);

    await request(app)
      .post("/auth/register")
      .send({ name: "Sem Verificacao", email: "sem.verificacao@qa.com", password: "Estudos123" })
      .expect(201);

    await request(app)
      .post("/auth/login")
      .send({ email: "sem.verificacao@qa.com", password: "Estudos123" })
      .expect(403);
  });

  it("recupera senha com token valido", async () => {
    await createVerifiedUser("reset@qa.com");

    const requested = await request(app)
      .post("/auth/request-password-reset")
      .send({ email: "reset@qa.com" })
      .expect(200);

    await request(app)
      .post("/auth/confirm-password-reset")
      .send({ token: requested.body.resetTokenDev, password: "NovaSenha123" })
      .expect(200);

    await request(app)
      .post("/auth/login")
      .send({ email: "reset@qa.com", password: "NovaSenha123" })
      .expect(200);
  });

  it("autentica por cookie httpOnly, rotaciona refresh token e encerra sessao", async () => {
    const registered = await request(app)
      .post("/auth/register")
      .send({ name: "Cookie QA", email: "cookie@qa.com", password: "Estudos123" })
      .expect(201);

    const verified = await request(app)
      .post("/auth/verify-email")
      .send({ token: registered.body.verificationTokenDev })
      .expect(200);
    expect(verified.headers["set-cookie"].join(";")).toContain("HttpOnly");

    await request(app)
      .get("/plans")
      .set("Cookie", verified.headers["set-cookie"])
      .expect(200);

    const refreshed = await request(app)
      .post("/auth/refresh")
      .set("Cookie", verified.headers["set-cookie"])
      .send({})
      .expect(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    expect(refreshed.body.refreshToken).toBeTruthy();

    await request(app)
      .post("/auth/logout")
      .set("Cookie", refreshed.headers["set-cookie"])
      .send({})
      .expect(200);
  });

  it("respeita limites de planos, disciplinas e topicos", async () => {
    const token = await createVerifiedUser("limites@qa.com");
    const auth = { Authorization: `Bearer ${token}` };
    const manyDisciplines = Array.from({ length: 101 }, (_, index) => `Disciplina ${index + 1}`).join("\n");

    await request(app)
      .post("/plans")
      .set(auth)
      .send({ name: "Plano invalido", disciplinesText: manyDisciplines })
      .expect(422);

    const planOne = await request(app)
      .post("/plans")
      .set(auth)
      .send({ name: "Plano 1", disciplinesText: "A\nB" })
      .expect(201);

    await request(app)
      .patch(`/plans/${planOne.body.plan.id}`)
      .set(auth)
      .send({ name: "Plano renomeado" })
      .expect(200);

    await request(app)
      .post("/plans")
      .set(auth)
      .send({ name: "Plano 2", disciplinesText: "C\nD" })
      .expect(201);

    await request(app)
      .post("/plans")
      .set(auth)
      .send({ name: "Plano 3", disciplinesText: "E\nF" })
      .expect(409);

    const manyTopics = Array.from({ length: 101 }, (_, index) => `Topico ${index + 1}`).join("\n");
    await request(app)
      .post(`/plans/${planOne.body.plan.id}/disciplines/${planOne.body.plan.disciplines[0].id}/topics`)
      .set(auth)
      .send({ topicsText: manyTopics })
      .expect(422);

    await request(app)
      .post(`/plans/${planOne.body.plan.id}/archive`)
      .set(auth)
      .send({})
      .expect(200);
  });

  it("impede acesso cruzado entre usuarios", async () => {
    const tokenA = await createVerifiedUser("a@qa.com");
    const tokenB = await createVerifiedUser("b@qa.com");
    const plan = await request(app)
      .post("/plans")
      .set({ Authorization: `Bearer ${tokenA}` })
      .send({ name: "Plano A", disciplinesText: "Direito" })
      .expect(201);

    await request(app)
      .post("/study-logs")
      .set({ Authorization: `Bearer ${tokenB}` })
      .send({
        planId: plan.body.plan.id,
        disciplineId: plan.body.plan.disciplines[0].id,
        studiedMinutes: 30,
        questionsTotal: 0,
        errorsTotal: 0
      })
      .expect(404);
  });

  it("registra estudo, prioriza revisao por desempenho e arquiva metricas no reset", async () => {
    const token = await createVerifiedUser("estudos@qa.com");
    const auth = { Authorization: `Bearer ${token}` };
    const plan = await request(app)
      .post("/plans")
      .set(auth)
      .send({ name: "Plano", disciplinesText: "Alta\nBaixa" })
      .expect(201);

    await request(app)
      .post("/study-logs")
      .set(auth)
      .send({
        planId: plan.body.plan.id,
        disciplineId: plan.body.plan.disciplines[0].id,
        studiedMinutes: 30,
        questionsTotal: 10,
        errorsTotal: 0
      })
      .expect(201);

    await request(app)
      .post("/study-logs")
      .set(auth)
      .send({
        planId: plan.body.plan.id,
        disciplineId: plan.body.plan.disciplines[1].id,
        studiedMinutes: 40,
        questionsTotal: 10,
        errorsTotal: 8
      })
      .expect(201);

    const reviews = await request(app).get("/reviews").set(auth).expect(200);
    expect(reviews.body.reviews[0].title).toBe("Baixa");

    await request(app).post(`/reviews/${reviews.body.reviews[0].id}/complete`).set(auth).send({}).expect(200);
    const afterComplete = await request(app).get("/reviews").set(auth).expect(200);
    expect(afterComplete.body.reviews.some((item: { id: string }) => item.id === reviews.body.reviews[0].id)).toBe(false);

    await request(app)
      .post("/study-logs")
      .set(auth)
      .send({
        planId: plan.body.plan.id,
        disciplineId: plan.body.plan.disciplines[0].id,
        studiedMinutes: 10,
        questionsTotal: 1,
        errorsTotal: 2
      })
      .expect(422);

    const reset = await request(app).post("/metrics/reset").set(auth).send({ reason: "Teste" }).expect(200);
    expect(reset.body.metrics.studiedMinutes).toBe(0);
  });
});
