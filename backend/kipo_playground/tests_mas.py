"""Testes automatizados da Camada Multiagente (Tropos / iStar 2.0 / piStar / AUML / BDI)."""

from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from .agents import (
    ACLMessage,
    ACLPerformative,
    BDICondition,
    BDIConditionError,
    BaseAgent,
    ProtocolTimeoutError,
    load_default_teia_istar_json,
)
from .models import AgentInteractionTrace, IStarModel


class MultiAgentSystemTests(APITestCase):
    def setUp(self):
        self.professor = User.objects.create_user(
            username="prof_mas",
            email="prof_mas@unb.br",
            password="StrongPassword123!",
            is_staff=False,
            is_superuser=False,
        )
        self.staff_admin = User.objects.create_user(
            username="staff_mas",
            email="staff_mas@unb.br",
            password="StrongPassword123!",
            is_staff=True,
            is_superuser=False,
        )
        self.superuser = User.objects.create_user(
            username="super_mas",
            email="super_mas@unb.br",
            password="StrongPassword123!",
            is_staff=True,
            is_superuser=True,
        )

    def test_mas_endpoints_strictly_restricted_to_superuser(self):
        # Anônimo -> 401
        self.assertEqual(self.client.get("/api/mas/models/").status_code, 401)
        self.assertEqual(self.client.get("/api/mas/agents/").status_code, 401)

        # Docente comum -> 403
        self.client.force_authenticate(user=self.professor)
        self.assertEqual(self.client.get("/api/mas/models/").status_code, 403)
        self.assertEqual(self.client.get("/api/mas/agents/").status_code, 403)
        self.assertEqual(self.client.get("/api/mas/traces/").status_code, 403)
        self.assertEqual(self.client.post("/api/mas/protocols/simulate/", {}, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/mas/istar/validate/", {}, format="json").status_code, 403)

        # Staff não-superusuário -> 403
        self.client.force_authenticate(user=self.staff_admin)
        self.assertEqual(self.client.get("/api/mas/models/").status_code, 403)
        self.assertEqual(self.client.post("/api/mas/protocols/simulate/", {}, format="json").status_code, 403)

    def test_default_teia_istar_model_seeds_and_validates_with_zero_errors(self):
        self.client.force_authenticate(user=self.superuser)

        # Auto-seed do modelo oficial do T.E.I.A.
        r_list = self.client.get("/api/mas/models/")
        self.assertEqual(r_list.status_code, 200)
        self.assertEqual(len(r_list.data), 1)
        default_model = r_list.data[0]
        self.assertTrue(default_model["padrao_sistema"])
        self.assertEqual(default_model["pistar_json"]["istar"], "2.0")

        # Validação iStar 2.0 / piStar no modelo oficial deve passar com 0 erros
        r_val = self.client.post(
            "/api/mas/istar/validate/",
            {"model": default_model["pistar_json"]},
            format="json",
        )
        self.assertEqual(r_val.status_code, 200)
        self.assertTrue(r_val.data["valid"], r_val.data["errors"])
        self.assertEqual(r_val.data["errors"], [])
        self.assertGreaterEqual(len(r_val.data["softgoals"]), 5)

        # Modelo padrão do sistema não pode ser excluído
        r_del_default = self.client.delete(f"/api/mas/models/{default_model['id']}/")
        self.assertEqual(r_del_default.status_code, 400)

        # CRUD de modelo customizado
        r_create = self.client.post(
            "/api/mas/models/",
            {"nome": "Experimento SD", "pistar_json": load_default_teia_istar_json()},
            format="json",
        )
        self.assertEqual(r_create.status_code, 201)
        cid = r_create.data["id"]

        r_upd = self.client.put(
            f"/api/mas/models/{cid}/",
            {"nome": "Experimento SD v2"},
            format="json",
        )
        self.assertEqual(r_upd.status_code, 200)
        self.assertEqual(r_upd.data["nome"], "Experimento SD v2")

        r_del = self.client.delete(f"/api/mas/models/{cid}/")
        self.assertEqual(r_del.status_code, 200)
        self.assertFalse(IStarModel.objects.filter(pk=cid).exists())

    def test_istar_validator_catches_metamodel_violations(self):
        self.client.force_authenticate(user=self.superuser)
        invalid_model = {
            "actors": [
                {
                    "id": "ag1", "text": "Agente 1", "type": "istar.Agent", "x": 100, "y": 100,
                    "nodes": [
                        {"id": "g1", "text": "Meta", "type": "istar.Goal", "x": 120, "y": 140},
                        {"id": "t1", "text": "T1", "type": "istar.Task", "x": 120, "y": 200},
                        {"id": "t2", "text": "T2", "type": "istar.Task", "x": 200, "y": 200},
                        {"id": "q1", "text": "Q1", "type": "istar.Quality", "x": 240, "y": 140},
                    ],
                },
                {"id": "ag2", "text": "Agente 2", "type": "istar.Agent", "x": 400, "y": 100, "nodes": []},
            ],
            "orphans": [],
            "dependencies": [],
            "links": [
                {"id": "l1", "type": "istar.IsALink", "source": "ag1", "target": "ag2"},
                {"id": "l2", "type": "istar.AndRefinementLink", "source": "t1", "target": "g1"},
                {"id": "l3", "type": "istar.OrRefinementLink", "source": "t2", "target": "g1"},
                {"id": "l4", "type": "istar.ContributionLink", "source": "t1", "target": "q1", "label": "help"},
                {"id": "l5", "type": "istar.QualificationLink", "source": "q1", "target": "t1"},
            ],
        }
        r = self.client.post("/api/mas/istar/validate/", {"model": invalid_model}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.data["valid"])
        rules = {e["rule"] for e in r.data["errors"]}
        self.assertIn("ISA_TYPE_MISMATCH", rules)
        self.assertIn("MIXED_AND_OR_REFINEMENT", rules)
        self.assertIn("CONTRIBUTION_QUALIFICATION_CONFLICT", rules)

    def test_auml_protocols_bdi_and_contract_net_quorum(self):
        self.client.force_authenticate(user=self.superuser)

        # 1. Agent Shells
        r_agents = self.client.get("/api/mas/agents/")
        self.assertEqual(r_agents.status_code, 200)
        agent_ids = {a["agent_id"] for a in r_agents.data["agents"]}
        self.assertIn("GatewayBNCCAgent", agent_ids)
        self.assertIn("PedagogicalOrchestratorAgent", agent_ids)
        self.assertIn("PeerReviewCoordinatorAgent", agent_ids)

        # 2. Protocolo Geração + Verificação BNCC (descarta código alucinado EF99FAKE01)
        r_bncc = self.client.post(
            "/api/mas/protocols/simulate/",
            {
                "protocol": "sd_geracao_plano_bncc",
                "disciplina": "História",
                "nivel": "Fundamental 2",
                "candidate_codes": ["EF06HI07", "EF99FAKE01"],
            },
            format="json",
        )
        self.assertEqual(r_bncc.status_code, 201)
        self.assertEqual(r_bncc.data["bncc_verification"]["invalid_codes"], ["EF99FAKE01"])
        self.assertEqual(len(r_bncc.data["bncc_verification"]["valid_skills"]), 1)
        self.assertTrue(
            AgentInteractionTrace.objects.filter(conversation_id=r_bncc.data["conversation_id"]).count() >= 5
        )

        # 3. Protocolo Contract Net com Quórum [weight = 2] + Norma N3 (rejeita autoavaliação)
        r_cnet = self.client.post(
            "/api/mas/protocols/simulate/",
            {
                "protocol": "sd_revisao_contract_net",
                "author_id": 10,
                "quorum": 2,
            },
            format="json",
        )
        self.assertEqual(r_cnet.status_code, 201)
        self.assertEqual(r_cnet.data["final_status"], "Aprovado")
        self.assertTrue(r_cnet.data["petri_edge_fired"])
        self.assertEqual(r_cnet.data["approval_tokens"], 2)
        perfs = [m["performative"] for m in r_cnet.data["messages"]]
        self.assertIn("cfp", perfs)
        self.assertIn("refuse", perfs)
        self.assertIn("reject-proposal", perfs)
        self.assertIn("accept-proposal", perfs)
        self.assertIn("inform-result", perfs)

        # 4. Consulta traces persistidos
        r_traces = self.client.get(f"/api/mas/traces/?conversation_id={r_cnet.data['conversation_id']}")
        self.assertEqual(r_traces.status_code, 200)
        self.assertGreaterEqual(r_traces.data["count"], 5)

    def test_bdi_precondition_and_timeout_enforcement(self):
        ag = BaseAgent(agent_id="TestAgent", group="TEIA_Test", roles=["Tester"])
        with self.assertRaises(BDIConditionError):
            ag.dispatch_acl(
                performative=ACLPerformative.REQUEST,
                receiver="Other",
                protocol="sd_test",
                content={"x": 1},
                conversation_id="conv-err",
                preconditions=[BDICondition("believe", "ready == True", lambda c: bool(c.get("ready")))],
                persist=False,
            )

        msg = ACLMessage(
            performative=ACLPerformative.REQUEST,
            sender="A",
            receiver="B",
            protocol="sd_test",
            timeout_ms=1,
        )
        msg.created_monotonic -= 1.0  # simula expiração {t..t+1ms}
        with self.assertRaises(ProtocolTimeoutError):
            msg.check_timeout()

    def test_telemetry_endpoint_returns_real_agents_and_is_superuser_only(self):
        self.assertEqual(self.client.get("/api/mas/telemetry/").status_code, 401)
        self.client.force_authenticate(user=self.professor)
        self.assertEqual(self.client.get("/api/mas/telemetry/").status_code, 403)
        self.client.force_authenticate(user=self.staff_admin)
        self.assertEqual(self.client.get("/api/mas/telemetry/").status_code, 403)

        self.client.force_authenticate(user=self.superuser)
        r = self.client.get("/api/mas/telemetry/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.data["agents"]), 5)
        self.assertGreaterEqual(len(r.data["softgoals"]), 4)
        self.assertIn("summary", r.data)

    def test_bncc_verify_separates_aprovadas_rejeitadas_and_inconclusivas(self):
        self.client.force_authenticate(user=self.superuser)
        r = self.client.post(
            "/api/mas/bncc/verify/",
            {"codes": ["EF06HI07", "EF99FAKE01", "CODIGO-INVALIDO"]},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["classification"]["aprovadas"], 1)
        self.assertEqual(r.data["classification"]["rejeitadas"], 1)
        self.assertEqual(r.data["classification"]["inconclusivas"], 1)
        self.assertEqual(r.data["invalid_codes"], ["EF99FAKE01"])
        self.assertEqual(len(r.data["inconclusive_items"]), 1)

    def test_traces_scrub_pii_and_safe_cleanup_respects_policy(self):
        self.client.force_authenticate(user=self.superuser)

        # Cria um trace real (com campos PII que devem ser sanitizados na leitura) e um simulado
        AgentInteractionTrace.objects.create(
            conversation_id="conv-real-pii",
            protocol="sd_geracao_plano_bncc",
            performative="inform-result",
            sender_agent="GatewayBNCCAgent",
            receiver_agent="PedagogicalOrchestratorAgent",
            payload={
                "mode": "operacao_real",
                "email": "docente@unb.br",
                "token": "secret-jwt-123",
                "disciplina": "História",
            },
            status="ok",
        )
        AgentInteractionTrace.objects.create(
            conversation_id="conv-sim-01",
            protocol="sd_revisao_contract_net",
            performative="cfp",
            sender_agent="PeerReviewCoordinatorAgent",
            receiver_agent="ReviewerPool",
            payload={"mode": "simulacao", "quorum": 2},
            status="ok",
        )

        # Verifica sanitização LGPD na leitura
        r_real = self.client.get("/api/mas/traces/?mode=operacao_real")
        self.assertEqual(r_real.status_code, 200)
        self.assertEqual(r_real.data["count"], 1)
        item = r_real.data["results"][0]
        self.assertFalse(item["is_simulation"])
        self.assertEqual(item["payload"]["email"], "[REDACTED-LGPD]")
        self.assertEqual(item["payload"]["token"], "[REDACTED-LGPD]")
        self.assertEqual(item["payload"]["disciplina"], "História")

        # Cleanup com menos de 7 dias deve ser recusado (400)
        r_bad = self.client.post(
            "/api/mas/traces/cleanup/",
            {"mode": "older_than", "retention_days": 3},
            format="json",
        )
        self.assertEqual(r_bad.status_code, 400)

        # Cleanup apenas simulações remove conv-sim-01 e preserva conv-real-pii
        r_clean = self.client.post(
            "/api/mas/traces/cleanup/",
            {"mode": "simulations_only"},
            format="json",
        )
        self.assertEqual(r_clean.status_code, 200)
        self.assertEqual(r_clean.data["deleted"], 1)
        self.assertTrue(AgentInteractionTrace.objects.filter(conversation_id="conv-real-pii").exists())
        self.assertFalse(AgentInteractionTrace.objects.filter(conversation_id="conv-sim-01").exists())
