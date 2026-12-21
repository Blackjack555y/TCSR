# Guía de estudio (PRIVADA, no se versiona)

**Objetivo:** que puedas explicar con tus palabras **qué hace, por qué así y cómo lo demuestras**
en cada capa. La nota es pregunta por pregunta, y una pregunta respondida "más o menos" vale 0.

**Método por sesión (45–60 min por capa):**

1. Lee la sección de la capa aquí y su documento en `docs/`.
2. Abre los archivos clave y **explícalos en voz alta** como si el profesor estuviera al lado.
3. Corre la demo de esa capa (está en `docs/11-roadmap-sustentacion.md`).
4. Responde las preguntas de autoevaluación **sin mirar**; luego compara.
5. Marca ✅ solo si lo explicaste sin dudar.

---

## Plan sugerido (5 días)

| Día | Capa | Peso |
| --- | --- | --- |
| 1 | Infraestructura: workspaces, estado S3, VPC/VPCE, recorrido del paquete | 30 % |
| 2 | Backend: GraphQL, SAGA, compensaciones, idempotencia, flags | 25 % |
| 3 | CI/CD: ruleset, promoción, pipelines, canary | 25 % |
| 4 | Observabilidad y frontend | 12 % + 8 % |
| 5 | Ensayo completo con cronómetro (`docs/11`), dos veces | — |

---

## Capa 1 · Infraestructura (30 %)

**Archivos clave**

| Archivo | Tienes que poder explicar |
| --- | --- |
| `infra/bootstrap/main.tf` | Por qué el bucket se crea aparte; versionamiento, cifrado, bloqueo público, lifecycle de 90 días, `prevent_destroy` |
| `infra/envs/backend.tf` + `backends/floci.s3.tfbackend` | Backend parcial; `workspace_key_prefix = "env:"`; `use_lockfile` |
| `infra/envs/locals.tf` | `local.env = terraform.workspace` y la guardia `precondition` |
| `infra/envs/main.tf` | Cómo se conectan los 7 módulos |
| `infra/modules/network/main.tf` | Subredes públicas y privadas en 2 AZ, IGW, NAT, **una tabla de rutas privada por AZ** |
| `infra/modules/vpc_endpoints/main.tf` | Gateway vs Interface; la **política** del VPCE de DynamoDB (`aegisvolt-*-<env>`); security group 443 desde la VPC |
| `infra/modules/dynamodb/main.tf` | 5 tablas por ambiente, `pk/sk`, GSI `by-status`, TTL, PITR, siembra de flags con `ignore_changes` |
| `infra/modules/api_gateway/main.tf` | API pública y privada, `VPC_LINK`, por qué la URI lleva el host del Ingress, resource policy `aws:SourceVpce`, throttling |
| `infra/modules/observability/main.tf` | Log groups por ambiente y servicio; los 3 metric filters y sus dimensiones |
| `scripts/tf.sh` | Selecciona y **verifica** el workspace; `versions` y `restore` |

**Conceptos**

- **Workspace:** varios estados con el mismo código. El estado vive en `env:/<ws>/terraform.tfstate`.
- **Estado (tfstate):** el mapa entre el código y los recursos reales. Si se corrompe, Terraform "no
  sabe" qué existe, por eso se versiona.
- **VPC Endpoint Gateway:** una ruta en la tabla de rutas hacia la prefix list del servicio. Solo
  existe para S3 y DynamoDB, y no tiene costo.
- **VPC Endpoint Interface:** una ENI con IP privada y DNS privado. Sirve para logs, monitoring,
  execute-api…
- **VPC Link:** cómo API Gateway (que vive fuera de tu VPC) entra a la VPC hasta un NLB interno.

**Autoevaluación**

1. Estoy en el workspace `test` y corro `apply`. ¿Por qué es imposible que borre la tabla
   `aegisvolt-billing-prod`? (Hay tres razones.)
2. ¿Qué archivo de S3 cambia cuando hago apply en dev? ¿Y cuando lo hago en prod?
3. Restauro una versión vieja del tfstate. ¿Qué hago justo después y por qué?
4. Un pod de test quiere escribir en DynamoDB. ¿Por dónde sale el paquete? ¿Qué lo detiene si
   intenta escribir en una tabla `-prod`?
5. ¿Para qué sirve la API `internal` si ya existe la `public`?
6. ¿Qué pasa si dos personas corren `apply` en el mismo workspace a la vez?

---

## Capa 2 · Backend (25 %)

**Archivos clave**

| Archivo | Tienes que poder explicar |
| --- | --- |
| `services/graphql-gateway/schema.graphql` | Queries, mutations y subscriptions; leerlo en voz alta |
| `graphql_gateway/saga/orchestrator.py` | `_steps`, `_run` (ejecutar y compensar), `_compensate` (**orden inverso**, reintentos), `confirm_arrival`, `cancel`, `expire`, `stop` (liquidación) |
| `graphql_gateway/saga/supervisor.py` | Vencimientos y fin automático; por qué es seguro con varias réplicas |
| `billing_wallet/repository.py` | `hold` / `release` / `capture` y la condición `status IN (HELD, CHARGED)` → **idempotencia** |
| `station_reservation/repository.py` | `reserve` (condición `AVAILABLE` + reserva `attribute_not_exists`), `release`, `expire_overdue` |
| `energy_dispatch/main.py` | La flag de falla → 503 `CHARGER_FAULT` |
| `libs/aegis_common/flags.py` | Tabla por ambiente, caché de 5 s, falla segura (flag inexistente = apagada) |
| `graphql_gateway/main.py` | Protecciones de GraphQL y allowlist de `Origin` para WebSocket |

**Conceptos**

- **SAGA:** secuencia de transacciones locales. Si una falla, se ejecutan las **compensaciones** de
  las anteriores en orden inverso. La consistencia es **eventual**, no ACID global.
- **Orquestación vs coreografía:**
  - **Orquestación:** un coordinador decide cada paso (nuestro caso).
  - **Coreografía:** cada servicio reacciona a eventos de los demás.
- **Idempotencia:** ejecutar la misma operación N veces tiene el mismo efecto que una. Aquí se
  logra con una llave (`saga_id`) y una **escritura condicional atómica**.
- **Retención (hold):** se aparta el dinero sin cobrarlo; luego se **liquida** (capture) o se
  **libera** (release).
- **Database-per-Service:** nadie lee la tabla de otro servicio; la integración es solo por API.

**Autoevaluación**

1. Dibuja la SAGA con sus 3 pasos, sus compensaciones y el cierre (liquidación).
2. Falla el paso 3. ¿Qué compensaciones corren y en qué orden? ¿Y si falla el paso 2? ¿Y el 1?
3. La liberación de saldo falla 3 veces seguidas. ¿Qué estado queda? ¿Quién lo detecta? ¿Cómo se
   arregla sin riesgo?
4. Explica, línea por línea, por qué liberar dos veces no devuelve el dinero dos veces.
5. ¿Qué es `AWAITING_ARRIVAL` y qué pasa cuando vence el plazo? ¿Qué pasa si el gateway está caído
   en ese momento?
6. ¿Cómo llega un cambio de flag a los servicios? ¿Y a la consola?
7. ¿Por qué marcar el conector como `CHARGING` es de "mejor esfuerzo" y no se compensa?

---

## Capa 3 · CI/CD (25 %)

**Archivos clave**

| Archivo | Tienes que poder explicar |
| --- | --- |
| `.github/rulesets/protected-branches.json` | Cada regla; por qué no hay bypass; por qué solo merge commit; los 6 checks |
| `.github/workflows/pr-checks.yml` | Los 6 jobs; dónde corre cada uno; cómo `e2e-tests` crea un ambiente completo con el mismo Terraform; `terraform-plan` en self-hosted |
| `.github/workflows/promote-guard.yml` | Las 3 transiciones válidas; por qué las ramas van por `env:` (inyección) |
| `.github/workflows/deploy.yml` | `TARGET_ENV = github.ref_name`; `terraform-apply` → `deploy-k8s`; `concurrency` |
| `scripts/deploy.sh` | El flujo canary paso a paso; primer despliegue vs misma etiqueta vs etiqueta nueva |
| `scripts/canary.py` | Las métricas, la dimensión `Version`, las 2 condiciones y el porqué del mínimo de tráfico |
| `k8s/overlays/dev/canary/kustomization.yaml` | `nameSuffix`, `track: canary`, el gateway canary llama a servicios canary, el Ingress canary |

**Conceptos**

- **Canary:** la versión nueva recibe un **porcentaje pequeño** del tráfico real. Si sus métricas
  son sanas pasa al 100 %; si no, se retira.
- **Pista completa:** los 4 servicios de la versión nueva van juntos, así que una petición nunca
  mezcla versiones.
- **Build once:** la etiqueta es el hash del código, por lo que la misma imagen viaja de dev a prod.

**Autoevaluación**

1. Intento `git push --force origin test`. ¿Qué regla lo bloquea y dónde se configuró?
2. Hago merge de un PR a `test`. Narra todo lo que pasa hasta que el pod nuevo atiende el 100 %.
3. ¿Qué pasa si abro un PR de `feature/x` directo a `prod`?
4. ¿Por qué `terraform-plan` no corre en un runner de GitHub?
5. Canary con 3 % de errores y 50 peticiones: ¿promueve? ¿Y con 0 % de errores y 10 peticiones?
6. ¿Cómo se ve el reparto 80/20 y quién lo controla?

---

## Capa 4 · Observabilidad (12 %)

**Archivos clave:**
- `libs/aegis_common/logging.py`: formato JSON, campos fijos protegidos, envío por lotes.
- `libs/aegis_common/web.py`: middleware de `correlation_id` y evento `http_request`.
- `observability/prefect/aegis_flows/flows.py` y `rules.py`: los dos flujos y las 12 reglas.

**Autoevaluación**

1. ¿Cómo viaja el `correlation_id` del gateway a billing?
2. ¿Qué comando encuentra todos los logs de una saga?
3. ¿Qué detecta `cobro_sin_reembolso` y cómo lo provocarías en una demo?
4. ¿Por qué el supervisor está en el gateway y no en Prefect?

---

## Capa 5 · Frontend (8 %)

**Archivos clave:**
- `frontend/src/api/client.ts`: HTTP más WSS con respaldo de sondeo.
- `frontend/src/hooks/useLive.ts`: suscripción con sondeo de respaldo.
- `frontend/nginx.conf`: mismo origen, proxy `/graphql`, CSP.
- `frontend/src/lib/saga.ts`: la línea de tiempo de la saga.

**Autoevaluación**

1. ¿Por qué la misma imagen sirve a los 3 ambientes?
2. ¿Por qué el navegador no necesita CORS?
3. ¿Qué protege la allowlist de `Origin` del WebSocket?

---

## Glosario rápido

| Término | Una línea |
| --- | --- |
| Workspace | Estado separado de Terraform con el mismo código |
| tfstate | Mapa entre el código y la realidad; versionado en S3 |
| VPCE Gateway / Interface | Ruta en la tabla de rutas / ENI con IP privada |
| VPC Link | Entrada privada de API Gateway a la VPC (NLB interno) |
| SAGA | Transacción larga con compensaciones; consistencia eventual |
| Compensación | Acción que deshace semánticamente un paso ya confirmado |
| Idempotencia | Repetir no cambia el resultado |
| Hold / Capture / Release | Retener, liquidar lo real, devolver |
| Canary | Versión nueva con poco tráfico real; se promueve o se retira según métricas |
| Ruleset | Reglas de rama de GitHub (sin force push, PR y checks obligatorios) |
| `correlation_id` | ID de una operación de punta a punta, en todos los logs |
| Feature flag | Interruptor de comportamiento sin redesplegar, por ambiente |
