# Roadmap de la sustentación (PRIVADO, no se versiona)

> **Regla de oro:** primero respondes con tus palabras en 2–3 frases y **después** lo muestras. La
> demo prueba lo que dijiste; no lo reemplaza.

---

## 0. Antes de entrar (60 min antes)

```bash
cd ~/Documents/GitHub/Parcial-Final-PAA
docker pull hello-world         # desbloquea gpg (credsStore de Docker Desktop): si pide la clave, escríbela
./scripts/deploy.sh build demo-ok    # imágenes del canary construidas ANTES: en vivo solo se despliegan
./scripts/deploy.sh build demo-bad
./scripts/demo.sh up            # Floci, runner, minikube, 3 ambientes, consolas, Prefect (~3 min)
./scripts/demo.sh reset-flags   # dev/test: tarifa + ultra ON · prod: todo OFF · falla OFF en los 3
./scripts/demo.sh check         # debe terminar en "Todo listo (25/25)"
./scripts/rubrica.sh            # opcional (~3 min): los 50 criterios de la rúbrica en vivo → 50/50
```

> **No hagas cambios de código el día de la sustentación:** un merge con cambios de código hace que
> el pipeline construya imágenes en tu equipo (credsStore/gpg).

**Pestañas abiertas, en este orden:**

1. **Consola dev:** http://127.0.0.1:3001
2. **Consola test:** http://127.0.0.1:3002
3. **Consola prod:** http://127.0.0.1:3003
4. **Prefect:** http://127.0.0.1:4200
5. **GitHub del repo:**
   - *Settings → Rules → Rulesets* (`aegisvolt-protected-environments`);
   - *Pull requests → Closed*;
   - *Actions*.
6. **VS Code:** con `README.md` abierto y el panel de archivos visible.
7. **Terminal:** en la raíz del repo, con la letra grande.

**Tokens admin** (pégalos en el botón 🔒 de cada consola):

```bash
./scripts/ui.sh token dev
./scripts/ui.sh token test
./scripts/ui.sh token prod
```

**Si algo sale en rojo en `check`**, vuelve a correr `./scripts/demo.sh up`: es seguro repetirlo.
Si una consola no carga: `./scripts/ui.sh stop && ./scripts/ui.sh start`.

---

## 1. Apertura (1 minuto, de memoria)

> "AegisVolt es una plataforma para que flotas de reparto eléctricas reserven, paguen y activen
> cargas en electrolineras. El flujo central es una **SAGA orquestada** de tres pasos:
> - reservar la bahía (con bloqueo temporal);
> - **retener** saldo de la billetera de la flota;
> - activar el cargador.
>
> Si un paso falla, se ejecutan **compensaciones idempotentes en orden inverso**. Al terminar se
> **liquida** solo la energía entregada.
>
> Corre en **tres ambientes aislados** (dev, test y prod): un workspace de Terraform, un estado en
> S3 versionado, tablas DynamoDB, un namespace de Kubernetes y log groups por ambiente. Todo cambio
> entra por PR y se promueve dev → test → prod; el despliegue es **canary** con análisis de
> métricas en CloudWatch. Prefect audita la consistencia de las sagas."

Mientras hablas, muestra el diagrama del README.

---

## 1.1 Qué mostrar por cada ítem de la rúbrica (tabla 5.2)

> Formato de cada ítem: **dónde** lo muestras → **comando** → **qué debe verse** → **frase clave**.
> Si el profesor no pregunta en orden, busca aquí el ítem por su nombre.

### Orden de presentación sugerido (15–20 min)

| Min | Bloque | Ítems de la rúbrica que cubre |
| ---: | --- | --- |
| 0–1 | Apertura con el diagrama del README | Contexto |
| 1–4 | **Consolas dev y prod lado a lado** + cambio de flag en dev | 5 (tiempo real, conectado a cada ambiente), 3 (aislamiento de flags) |
| 4–8 | **SAGA con falla en test** + tablas + `retryCompensation` | 3 (SAGA, compensaciones, idempotencia), 5 (estado de compensaciones) |
| 8–10 | **CloudWatch** con el `correlation_id` de esa saga + **Prefect** | 4 (completo) |
| 10–14 | **Terraform**: workspaces, tfstate versionado, VPC/VPCE, DynamoDB, recorrido por API Gateway | 1 (completo) |
| 14–18 | **GitHub**: ruleset + push rechazado en vivo, PR de promoción, `deploy.yml`, canary | 2 (completo) |
| 18–20 | Preguntas | — |

> Empezar por la consola y la SAGA "engancha": se ve el sistema funcionando. Luego se explica cómo
> está construido (Terraform) y cómo llega a producción (CI/CD).

---

### 1 · Infraestructura como Código (30 %)

**1.1 · Uso real de Workspaces (dev, test, prod)**
- **Dónde:** terminal + `infra/envs/locals.tf` abierto en VS Code.
- **Comando:**
  ```bash
  (cd infra/envs && terraform workspace list)       # default, dev, prod, test
  ./scripts/tf.sh test plan | tail -3                # "No changes"; todo lo que nombra lleva "-test"
  ```
- **Qué debe verse:** los 3 workspaces; el `▶ Terraform: workspace=test … estado=s3://aegisvolt-tfstate/env:/test/terraform.tfstate`.
- **Frase clave:** "El ambiente ES el workspace: `local.env = terraform.workspace`. No hay una variable `env` que se pueda pasar por error, y un `precondition` rechaza el workspace `default`."

**1.2 · Versionamiento e historial del tfstate en S3**
- **Dónde:** terminal.
- **Comando:**
  ```bash
  aws --endpoint-url http://localhost:4566 s3 ls s3://aegisvolt-tfstate --recursive | grep -v tflock
  ./scripts/tf.sh dev versions                        # tabla de versiones (15 en dev)
  ```
- **Qué debe verse:** `env:/dev/…`, `env:/test/…`, `env:/prod/…` y `bootstrap/…`; varias versiones con fecha y `VersionId`.
- **Frase clave:** "Cada `apply` deja una versión nueva y las anteriores se conservan 90 días. Para restaurar, `./scripts/tf.sh dev restore <VersionId>` copia la versión vieja encima de la actual, así que no se borra nada y la restauración también se puede deshacer."
- **Archivo:** `infra/bootstrap/main.tf` (versionamiento, cifrado, bloqueo público, lifecycle, `prevent_destroy`).

**1.3 · Red privada: VPC y VPCE hacia API Gateway/Kubernetes**
- **Dónde:** terminal + `infra/modules/vpc_endpoints/main.tf` y `infra/modules/api_gateway/main.tf`.
- **Comando:**
  ```bash
  ./scripts/tf.sh dev output vpc_endpoints                                   # dynamodb, s3, execute-api, logs, monitoring
  ./scripts/api.sh dev '{ environment { name version } }' -v                 # entra por API Gateway y responde el pod
  ```
- **Qué debe verse:** los 5 VPCE; `▶ POST http://localhost:4566/restapis/<id>/dev/_user_request_/graphql`, `HTTP 200`, `x-aegis-version` y `x-correlation-id`.
- **Frase clave:** "API Gateway entra a la VPC por el **VPC Link** hacia un **NLB interno**, de ahí al Ingress y al pod. Los pods llegan a DynamoDB por el **VPC Endpoint Gateway**, cuya política solo permite las tablas del ambiente, y a los logs por un **VPCE Interface**. Nada sale a internet."
- **Mostrar en el código:** la política `OnlyThisEnvironmentTables` del VPCE de DynamoDB y la integración `connection_type = "VPC_LINK"`.

**1.4 · Tablas DynamoDB (con Floci)**
- **Dónde:** terminal + `infra/modules/dynamodb/main.tf`.
- **Comando:**
  ```bash
  aws --endpoint-url http://localhost:4566 dynamodb list-tables --output table
  ```
- **Qué debe verse:** 15 tablas, `aegisvolt-{reservations,billing,dispatch,sagas,flags}-{dev,test,prod}`.
- **Frase clave:** "Database-per-Service: cada microservicio es dueño de su tabla y nadie lee la tabla de otro. Por ambiente, con PITR, cifrado y protección contra borrado en prod."

---

### 2 · CI/CD, gobernanza de Git, ambientes estáticos y canary (25 %)

**2.1 · Protección de ramas (force push y push directo bloqueados)**
- **Dónde:** GitHub → *Settings → Rules → Rulesets → aegisvolt-protected-environments* + terminal.
- **Comando:** la versión segura de la sección **6.2-a** (`git commit-tree` y los dos `git push`).
- **Qué debe verse:** `! [remote rejected] … push declined due to repository rule violations` en ambos casos; en GitHub, las reglas *Restrict deletions*, *Block force pushes*, *Require a pull request* y *Require status checks* con los 6 checks, y **sin bypass**.
- **Frase clave:** "Ni el administrador puede saltárselo. Solo se permite merge commit, para que dev, test y prod compartan historia al promover."

**2.2 · Flujo de promoción por PR (feature → dev → test → prod)**
- **Dónde:** GitHub → *Pull requests → Closed*, y `.github/workflows/promote-guard.yml`.
- **Qué mostrar:** la secuencia de una fase completa, por ejemplo **#23** (`feature/mejoras-funcionales → dev`), **#24** (`dev → test`) y **#25** (`test → prod`); y el **#4** (`feature/prueba-promote-guard → test`), **cerrado sin merge** porque `promote-guard` falló.
- **Frase clave:** "`promote-guard` es un check obligatorio que solo acepta `feature/* → dev`, `dev → test` y `test → prod`. Las ramas se leen por variables de entorno, no interpoladas, para evitar inyección."

**2.3 · Tests (unit, integration, e2e) y `terraform plan` en el PR**
- **Dónde:** GitHub → PR **#24** → pestaña *Checks* y el comentario del bot con el plan; PR **#11** → historial de commits.
- **Qué debe verse:**
  - en el #24, los 6 checks en verde y el comentario **"Terraform plan · workspace `test`"**;
  - en el #11, el commit "prueba rota a propósito" con `unit-tests` en rojo y el merge bloqueado; después, el revert y el merge.
- **Frase clave:** "`terraform-plan` corre en el runner self-hosted porque necesita el tfstate **real** del ambiente destino; además falla si el plan toca recursos de otro ambiente. El e2e crea un ambiente completo con el mismo Terraform y los contenedores."
- **Archivo:** `.github/workflows/pr-checks.yml`.

**2.4 · `terraform apply` dinámico según la rama destino**
- **Dónde:** `.github/workflows/deploy.yml` + GitHub → *Actions → deploy* (un run de `test`).
- **Qué mostrar en el YAML:**
  - `on: push: branches: [dev, test, prod]`;
  - `TARGET_ENV: ${{ github.ref_name }}`;
  - `./scripts/tf.sh "$TARGET_ENV" plan/apply`;
  - `concurrency: deploy-<rama>`;
  - `environment: <rama>`.
- **Qué debe verse en Actions:** los jobs `terraform-apply` → `deploy-k8s`; en el resumen, "Despliegue `test`" y la tabla de versiones del tfstate.
- **Frase clave:** "Por el ruleset, ese push solo puede ser el merge de un PR. La rama que recibió el merge **es** el workspace; `tf.sh` lo selecciona y verifica antes del apply."

**2.5 · Estrategia canary en Kubernetes**
- **Dónde:** terminal (imágenes construidas **antes** de entrar) + `scripts/canary.py` y `k8s/overlays/dev/canary/kustomization.yaml`.
- **Comando:**
  ```bash
  ./scripts/deploy.sh dev demo-ok                 # → 80/20 medido → PROMOTE → 100 %
  ./scripts/deploy.sh dev demo-bad --chaos 0.5    # → ~45 % de errores → ROLLBACK automático
  ./scripts/deploy.sh status dev
  ./scripts/deploy.sh dev "$(./scripts/deploy.sh image-tag)"   # al final: volver a la versión del pipeline
  ```
- **Qué debe verse:** el reparto `versión estable ~80 % / nueva ~20 %`; la tabla del análisis (peticiones y errores 5xx por servicio); `Decisión: PROMOTE` o `ROLLBACK`.
- **Plan B sin tiempo:** GitHub → *Actions → deploy* del PR #23 → job `deploy-k8s` → resumen con el análisis canary.
- **Frase clave:** "El 20 % lo fija ingress-nginx con un peso exacto. La condición para pasar al 100 % es: ≥ 20 peticiones, errores 5xx de la versión nueva ≤ 5 % (métricas de CloudWatch generadas por metric filters de Terraform, filtradas por `Version`) y pods canary sin reinicios. Si no se cumple, rollback y la versión estable nunca se tocó."

---

### 3 · Backend, microservicios, Kubernetes, GraphQL, SAGA y feature flags (25 %)

**3.1 · Diseño del esquema GraphQL**
- **Dónde:** `services/graphql-gateway/schema.graphql` en VS Code.
- **Qué recorrer:** `type Query` (stations, wallet, quote, sagas, telemetry, featureFlags, environment) → `type Mutation` (`reserveAndStartCharging`, `confirmArrival`, `cancelReservation`, `stopCharging`, `retryCompensation`, `setFeatureFlag`) → `type Subscription` (stations, sagas, featureFlags) → el input `ReserveChargeInput` (`idempotencyKey`, `arrivalMinutes`).
- **Frase clave:** "Un esquema unificado sobre 3 servicios. Queries y mutaciones por HTTPS y suscripciones por WSS. Tiene protecciones: límites de alias, tokens y profundidad; introspección apagada en prod; errores internos enmascarados. `lint-build` falla si el archivo no coincide con el código."

**3.2 · Desacople de microservicios en Docker/Kubernetes**
- **Dónde:** terminal + un `services/*/Dockerfile` + `k8s/base/platform/networkpolicy.yaml`.
- **Comando:**
  ```bash
  kubectl get deploy,svc -n aegisvolt-test
  docker images 'aegisvolt/*' --format '{{.Repository}}:{{.Tag}}' | sort | head
  ```
- **Qué debe verse:** 4 Deployments y sus Services por namespace, más la consola; una imagen por servicio.
- **Frase clave:** "Cada servicio tiene su imagen, su Deployment, su tabla y su API. Solo se hablan por HTTP. La NetworkPolicy es deny-by-default: los microservicios solo aceptan tráfico del gateway. Los pods corren sin root, con sistema de archivos de solo lectura y Pod Security `restricted`."

**3.3 · Transacciones compensatorias (SAGA) ante fallos inducidos**
- **Dónde:** consola de **test** (:3002) + terminal.
- **Pasos:** sección **6.3-a**:
  1. activar *Simular falla del cargador*;
  2. *Iniciar carga*;
  3. abrir la saga en el historial;
  4. ver las 3 tablas;
  5. `retryCompensation`, sección **6.3-b**.
- **Qué debe verse:**
  - la línea de tiempo `✓ Reservar → ✓ Retener saldo → ✕ Activar ↩ ✓ Liberar saldo ↩ ✓ Liberar bahía`;
  - en las tablas: billing `RELEASED`, reservations `RELEASED`, conector `AVAILABLE`, dispatch `FAILED`;
  - el saldo igual;
  - el reintento responde "ya RELEASED (idempotente)".
- **Frase clave:** "Falló el paso 3 y el orquestador compensó **en orden inverso**. Cada servicio solo tocó su tabla. Las compensaciones son idempotentes por `saga_id` y escrituras condicionales, por eso reintentarlas es seguro."
- **Extra (si preguntan por timeouts):** reserva anticipada de 1 min sin confirmar → `COMPENSATED / arrival:EXPIRED` (SAGA de larga duración).
- **Al terminar:** apagar la flag.

**3.4 · Aislamiento del estado de las feature flags por ambiente**
- **Dónde:** consolas de **dev** (:3001) y **prod** (:3003) lado a lado + terminal.
- **Comando:**
  ```bash
  for e in dev prod; do echo "== $e"; aws --endpoint-url http://localhost:4566 dynamodb scan \
    --table-name aegisvolt-flags-$e --query 'Items[].[pk.S,enabled.BOOL,updated_by.S]' --output text; done
  ```
- **Qué debe verse:** en dev, tarifa y ultra en `True`; en prod todo `False` con `updated_by = terraform`. Al cambiar una flag en dev, solo cambia la consola de dev.
- **Frase clave:** "Una tabla de flags por ambiente. Terraform siembra los valores iniciales con `ignore_changes`, así que un apply no revierte un cambio en caliente."

---

### 4 · Observabilidad: CloudWatch + Prefect (12 %)

**4.1 · Trazabilidad de logs en CloudWatch por ambiente y `correlation_id`**
- **Dónde:** terminal, con el `correlation_id` copiado de la saga de 3.3 (botón *copiar* en la consola).
- **Comando:** el bucle `filter-log-events` de la sección **6.4-a** sobre `/aegisvolt/test/*`.
- **Qué debe verse:** el mismo `correlation_id` en los **4** log groups:
  - gateway: `saga_started`, `saga_step_failed`, `saga_compensating`, `saga_compensated`;
  - dispatch: `charger_fault`;
  - billing: `funds_held`, `funds_released`;
  - reservations: `connector_reserved`, `connector_released`.
- **Frase clave:** "Log groups `/aegisvolt/<env>/<servicio>`. Cada línea es JSON con `correlation_id`, `saga_id`, `env`, `service` y `version`. El gateway propaga `X-Correlation-Id` a cada servicio. Los metric filters convierten esos logs en métricas que usa el canary."
- **Archivos:** `libs/aegis_common/logging.py` y `libs/aegis_common/web.py`.

**4.2 · Flujos de Prefect que supervisan la arquitectura y las SAGA**
- **Dónde:** http://127.0.0.1:4200.
- **Qué mostrar:**
  1. *Deployments*: los 3 (salud cada 5 min, auditoría cada 10 min, con remediación) → *Quick run* de `aegisvolt-salud-ambientes`.
  2. *Runs*: el historial (un punto rojo = la auditoría que detectó la compensación fallida de la demo).
  3. El run → tasks `chequear-ambiente` ×3 en paralelo.
  4. *Artifacts*: `salud-ambientes` (3 ambientes, versión, servicios 3/3, tablas 5/5) y `auditoria-saga-resumen` (sagas por estado y compensadas; ✅ consistente).
- **Frase clave:** "CloudWatch dice **qué pasó** en una petición. Prefect dice si **el sistema es consistente**: cruza la bitácora de sagas con lo que dice cada servicio (12 reglas: retenciones sin liberar, bahías retenidas, sagas atascadas…). La remediación reintenta compensaciones idempotentes por la API, nunca escribe en las tablas."
- **Si `test` sale 🟡 DEGRADED:** "detectó los 503 del cargador que acabamos de provocar".

---

### 5 · Capa de presentación: frontend web (8 %)

**5.1 · Interfaz conectada al endpoint GraphQL de cada ambiente**
- **Dónde:** las 3 consolas (:3001, :3002, :3003).
- **Qué debe verse:**
  - el distintivo **DEV** violeta, **TEST** ámbar y **PROD** rojo;
  - la versión `v<hash>` igual en los 3;
  - el indicador `● En vivo · WSS`.
- **Frase clave:** "La consola sabe a qué ambiente está conectada porque se lo dice el gateway (query `environment`). nginx reenvía `/graphql` al gateway de su namespace: la misma imagen sirve a los 3 ambientes."

**5.2 · En tiempo real: feature flags y estado de reservas/compensaciones**
- **Dónde:** consolas de dev y prod lado a lado (flags); consola de test (SAGA).
- **Qué mostrar:**
  - en dev, apagar *Tarifa dinámica*: el interruptor y la cotización cambian sin recargar, y prod no cambia;
  - durante la SAGA: loader → resultado; el conector pasa de *Reservado* a *Disponible*; la línea de tiempo con las compensaciones; la billetera con *Liberado*;
  - con *Llega en 1 min*: el conector muestra *Reservado · 0:59* en cuenta regresiva.
- **Frase clave:** "Suscripciones GraphQL por WebSocket: el servidor empuja los cambios. Si el socket cae, la consola pasa a sondeo HTTP y lo indica."

---

## 2. Banco de preguntas

### 6.1-a · "¿Cómo garantiza que un `apply` en test no sobrescriba las tablas ni el estado de prod?"

**Respuesta (5 capas):**

1. **El ambiente es el workspace, no una variable.** En `infra/envs/locals.tf`:
   `local.env = terraform.workspace`. No existe un `-var env=prod` que se pueda pasar por error.
   Todos los nombres salen de ahí: `aegisvolt-billing-test`, `/aegisvolt/test/...`.
2. **Estado separado.** Con workspaces, el backend S3 guarda cada ambiente en
   `env:/<workspace>/terraform.tfstate`. Estando en `test`, Terraform **solo carga el estado de
   test**: los recursos de prod ni siquiera existen para él.
3. **Guardia del workspace.** Un `precondition` hace fallar el plan en `default` o en cualquier
   nombre que no sea dev, test o prod.
4. **Guardia del plan en CI.** `scripts/check_plan_env.py` rechaza un plan que mencione recursos
   de otro ambiente.
5. **El pipeline deriva el workspace de la rama:** `TARGET_ENV = github.ref_name`.

**Extra:** la política del VPC Endpoint de DynamoDB solo permite tablas `aegisvolt-*-<env>`.

**Demo:**

```bash
aws --endpoint-url http://localhost:4566 s3 ls s3://aegisvolt-tfstate --recursive | grep -v tflock
#   env:/dev/terraform.tfstate · env:/test/... · env:/prod/... · bootstrap/...
./scripts/tf.sh test plan | tail -3          # "No changes", y todo lo que nombra lleva "-test"
cd infra/envs && terraform workspace select default && \
  terraform plan -var-file=floci.tfvars 2>&1 | grep -A2 "precondition"; terraform workspace select dev; cd -
```

**Si falla:** muestra `infra/envs/locals.tf` y `docs/03-fase-1-terraform.md` (sección 6.1-a).

---

### 6.1-b · "Muestre las versiones anteriores del tfstate de dev y cómo restauraría una"

**Respuesta:**

- El bucket `aegisvolt-tfstate` tiene **versionamiento habilitado**: cada `apply` crea una versión
  nueva y las anteriores se conservan 90 días.
- También tiene cifrado, bloqueo de acceso público y bloqueo concurrente (`use_lockfile`).
- Para restaurar, copio la versión anterior **encima** de la actual. Eso crea una versión *nueva*
  con el contenido viejo, así que no se borra nada y la restauración también se puede deshacer.
  Después corro `terraform plan` para ver qué difiere de la realidad.

**Demo:**

```bash
./scripts/tf.sh dev versions                      # tabla Fecha | Actual | Bytes | VersionId
./scripts/tf.sh dev restore <VersionId-anterior>  # pide confirmación con "s"
./scripts/tf.sh dev plan | tail -3                # muestra lo que cambiaría
./scripts/tf.sh dev restore <VersionId-más-reciente>   # deja todo como estaba
```

**Comandos crudos** (si piden hacerlo "a mano"):

```bash
aws --endpoint-url http://localhost:4566 s3api list-object-versions \
  --bucket aegisvolt-tfstate --prefix env:/dev/terraform.tfstate
```

---

### 6.1-c · "Explique el recorrido de un paquete desde API Gateway hasta el pod"

**Respuesta:**

1. **Entrada:** el cliente llama a la **API REST pública** (`aegisvolt-dev-public`, stage `dev`).
2. **API Gateway:** la integración es `HTTP_PROXY` con `connection_type = VPC_LINK`. El VPC Link es
   una ENI administrada **dentro de la VPC** que lleva al **NLB interno**, en subredes privadas y
   sin IP pública. La URI lleva el host `api.dev.aegisvolt.local`, que es el `Host` con el que el
   Ingress enruta al ambiente.
3. **Clúster:** NLB → **Ingress (ingress-nginx)** → Service `graphql-gateway` → **pod**.
4. **Entre servicios:** el pod llama a los microservicios por Services ClusterIP. Una NetworkPolicy
   solo permite gateway → servicios.
5. **Salida a AWS:**
   - los servicios llaman a DynamoDB; la **tabla de rutas privada** tiene la ruta a la *prefix list*
     de DynamoDB por el **VPC Endpoint Gateway**, y su política solo permite tablas del ambiente;
   - los logs van por el **VPC Endpoint Interface** de `logs`, con DNS privado y un security group
     que solo acepta 443 desde la VPC;
   - nada sale a internet.

**Qué controla cada tramo:**

| Tramo | Control |
| --- | --- |
| API pública | Throttling del stage |
| API interna | Resource policy `aws:SourceVpce` |
| VPC Link | Solo llega a ese NLB |
| NLB | `internal = true` |
| Subredes privadas | Ruta `0.0.0.0/0` hacia NAT, nunca hacia IGW |
| Salida a AWS | Tablas de rutas privadas → VPCE Gateway; security group del VPCE Interface |
| Dentro del clúster | NetworkPolicy deny-by-default |

**Demo (el recorrido real, entrando por API Gateway):**

```bash
./scripts/api.sh dev '{ environment { name version } stations { stationId } }' -v
#   ▶ POST http://localhost:4566/restapis/<id>/dev/_user_request_/graphql
#   x-aegis-version: <hash>   x-correlation-id: corr-…   → respondió el pod de dev
./scripts/tf.sh dev output vpc_endpoints               # dynamodb, s3, execute-api, logs, monitoring
```

**Honestidad (Floci):** el VPC Link y el NLB existen en Floci, pero son emulados. Floci usa el
hostname de la URI para conectarse, y ese hostname se resuelve a minikube. **En AWS real el
tráfico va por el NLB.** La configuración de Terraform es la misma en ambos casos. El PrivateLink
hacia el Ingress (VPC Endpoint Service) está en el código, pero Floci no lo soporta
(`enable_privatelink = false`).

---

### 6.2-a · "Intente un `git push --force` o un push directo a test"

**Demo:**

```bash
# Versión SEGURA: crea un commit de prueba sin tocar tu carpeta de trabajo ni tu rama actual
git fetch origin test
C=$(git commit-tree "origin/test^{tree}" -p origin/test -m "intento de push directo")
git push origin $C:refs/heads/test           # → ! [remote rejected] … push declined due to repository rule violations
git push --force origin $C:refs/heads/test   # → igual de rechazado (GH013)
```

> No uses `git reset --hard` en la demo: si tuvieras cambios sin commit, se perderían.

**Respuesta:**

- El **ruleset `aegisvolt-protected-environments`** (GitHub → *Settings → Rules*) aplica a dev,
  test y prod con estas reglas:
  - `non_fast_forward`: bloquea el force push;
  - `deletion`: impide borrar la rama;
  - `pull_request`: exige PR, solo con merge commit;
  - `required_status_checks`: los 6 checks.
- **Sin bypass**, ni siquiera para el administrador.
- **Por qué solo merge commit:** con squash, dev y test divergirían en cada promoción.

**Muéstralo:** el ruleset en GitHub y `.github/rulesets/protected-branches.json`.

---

### 6.2-b · "¿Cómo determina el YAML sobre qué ambiente correr `terraform apply`?"

Abre `.github/workflows/deploy.yml` y explícalo así:

- El trigger es `push` a `dev`, `test` o `prod`. Por el ruleset, ese push solo puede ser el **merge
  de un PR**.
- `TARGET_ENV: ${{ github.ref_name }}`: la rama que recibió el merge **es** el ambiente.
- `./scripts/tf.sh "$TARGET_ENV" plan/apply` hace `terraform workspace select $TARGET_ENV` y
  **verifica** que el workspace activo coincida antes de hacer el apply.
- Antes del apply corre `check_plan_env.py`.
- `concurrency: deploy-<rama>` evita dos despliegues simultáneos del mismo ambiente.
- `environment: <rama>` registra el despliegue en GitHub Environments.
- Después, el job `deploy-k8s` despliega el namespace `aegisvolt-$TARGET_ENV`.

**En el PR:** el job `terraform-plan` hace lo mismo con `github.base_ref` (la rama destino) y deja el
plan como comentario. Muestra un PR de promoción, por ejemplo el #24.

---

### 6.2-c · "¿Qué métrica o condición evalúa el canary antes de pasar del 20 % al 100 %?"

**Respuesta:**

- **Las métricas:** `scripts/canary.py` consulta CloudWatch, namespace `AegisVolt/<env>`, métricas
  `HttpRequests` y `HttpErrors`, con la dimensión **`Version = <etiqueta nueva>`**. Las generan
  **metric filters de Terraform** a partir de los logs JSON (`status >= 500`).
- **Las condiciones**, todas obligatorias:
  - al menos **20 peticiones** al gateway canary (sin datos no se promueve);
  - errores 5xx / peticiones de la versión nueva **≤ 5 %**;
  - pods canary `Ready` **sin reinicios**.
- **El peso:** lo controla ingress-nginx (`canary-weight: 20`). Es un porcentaje exacto de
  peticiones; medido, el reparto fue 80/20.
- **Si pasa:** la pista estable toma la imagen nueva con un rolling update (`maxUnavailable: 0`) y
  el canary se elimina.
- **Si no:** el peso vuelve a 0, el canary se borra y la estable nunca se tocó.

**Demo (unos 2,5 min cada una):**

```bash
# (imágenes construidas antes de entrar: aquí solo se despliegan)
./scripts/deploy.sh dev demo-ok                 # → PROMOTE
./scripts/deploy.sh dev demo-bad --chaos 0.5    # → ROLLBACK
./scripts/deploy.sh status dev
# Al final: volver dev a la versión del pipeline
./scripts/deploy.sh dev "$(./scripts/deploy.sh image-tag)"
```

**Si no hay tiempo:** muestra el job `deploy-k8s` de un despliegue en GitHub Actions; su resumen
tiene la tabla del análisis.

---

### 6.3-a · "Active la flag de falla en test, dispare la reserva y muestre la compensación en las tablas"

**Demo en la consola de test (:3002):**

1. Activa *Simular falla del cargador*. El interruptor se pone rojo **sin recargar**.
2. Elige *Ya está en la bahía* y pulsa **⚡ Iniciar carga**. Aparece el loader y luego "↩ Rollback
   distribuido completado".
3. En el historial, abre la saga: `✓ Reservar → ✓ Retener saldo → ✕ Activar ↩ ✓ Liberar saldo ↩ ✓ Liberar bahía`.
4. Copia el `saga_id` con el botón.

**Las tablas** (reemplaza `$SID`):

```bash
A() { aws --endpoint-url http://localhost:4566 "$@"; }
A dynamodb get-item --table-name aegisvolt-billing-test \
  --key '{"pk":{"S":"WALLET#fleet-rapidoexpress"},"sk":{"S":"TXN#'$SID'"}}' \
  --query 'Item.{estado:status.S,monto:amount_cents.N,motivo:refund_reason.S}'
#   estado RELEASED · motivo dispatch:CHARGER_FAULT
A dynamodb get-item --table-name aegisvolt-reservations-test \
  --key '{"pk":{"S":"RESERVATION#'$SID'"},"sk":{"S":"META"}}' --query 'Item.{estado:status.S,motivo:reason.S}'
#   estado RELEASED
A dynamodb query --table-name aegisvolt-sagas-test --key-condition-expression 'pk = :p' \
  --expression-attribute-values '{":p":{"S":"SAGA#'$SID'"}}' --query 'Items[].[sk.S,step.S,action.S,outcome.S]' --output table
```

**Lo que dices:**

- Falló el paso 3 y el orquestador compensó **en orden inverso**: primero liberó la retención en
  billing y después liberó la bahía en reservations.
- Cada servicio solo tocó **su** tabla.
- El saldo de la flota vuelve a ser el mismo de antes.

**Al terminar:** apaga la flag.

**Si la consola falla**, por API Gateway:

```bash
./scripts/api.sh test 'mutation { setFeatureFlag(name: "SIMULATE_CHARGER_HARDWARE_FAULT", enabled: true) { enabled } }' --admin
sleep 6   # caché de flags de 5 s en cada servicio
./scripts/api.sh test 'mutation { reserveAndStartCharging(input: {stationId: "bog-norte", connectorId: "c1", fleetId: "fleet-rapidoexpress", kwh: 30}) { saga { sagaId status correlationId events { step action outcome } } } }'
```

---

### 6.3-b · "¿Cómo evita problemas si una compensación se procesa dos veces?"

**Respuesta:**

- **La llave es el `saga_id`.** Viaja en cada llamada y cada servicio lo usa como llave con
  **escrituras condicionales de DynamoDB**. La condición y la escritura son **una sola operación
  atómica**, así que no hay carrera entre leer y escribir.
- **Liberar la retención:** `TransactWriteItems` con la condición `status IN (HELD, CHARGED)` →
  `RELEASED`, más `saldo += monto`. La segunda vez la condición falla y responde "ya RELEASED (idempotente)"
  **sin tocar el saldo**.
- **Liberar la bahía:** condición `reserved_by = saga_id` y reserva `RESERVED`. La segunda vez
  responde "ya liberada".
- **Consecuencias:**
  - el orquestador puede **reintentar** compensaciones con backoff;
  - `retryCompensation` puede re-ejecutarlas **todas**;
  - varias réplicas del supervisor pueden actuar sobre la misma saga sin duplicar dinero.
- **Del lado del cliente:** `idempotencyKey` usa UUIDv5, así que la misma llave produce la misma
  saga y una sola retención.

**Demo:**

```bash
./scripts/api.sh test 'mutation { retryCompensation(sagaId: "'$SID'") { saga { status events { step action detail } } } }' --admin
#   las últimas compensaciones dicen "released=False, detail=ya RELEASED (idempotente)"
#   el saldo NO cambió
```

**Código para mostrar:** `services/billing-wallet-service/billing_wallet/repository.py`,
métodos `release` y `_close` (la condición `#s IN (:held, :legacy)`).

---

### 6.4-a · "Muestre la ejecución del flujo en Prefect y rastree en CloudWatch el `correlation_id` de una saga fallida"

**Prefect (http://127.0.0.1:4200):**

- **Deployments:** `aegisvolt-salud-ambientes/cada-5-min` → *Quick run*.
- **Runs:** abre el run para ver las tasks `chequear-ambiente` ×3 (en paralelo).
- **Artifacts:** `salud-ambientes`, con los 3 ambientes en 🟢 OK y su versión.
- **Auditoría:** `aegisvolt-auditoria-saga/cada-10-min` → artifact `auditoria-saga-resumen`, que
  lista las sagas por estado y las compensadas.

**Si `test` sale 🟡 DEGRADED** justo después de la demo 6.3, **es lo esperado**: el flujo detectó
los errores 503 del cargador que acabas de provocar ("1 errores 5xx en 15 min"). Dilo así: *"la
observabilidad detectó la falla que inyectamos"*. Pasados 15 minutos vuelve a 🟢 OK.

**CloudWatch** (con el `correlationId` de la saga del punto 6.3-a):

```bash
CID=corr-…
for g in graphql-gateway billing-wallet-service energy-dispatch-service station-reservation-service; do
  echo "== $g"; aws --endpoint-url http://localhost:4566 logs filter-log-events \
    --log-group-name /aegisvolt/test/$g --filter-pattern "{ \$.correlation_id = \"$CID\" }" \
    --query 'events[].message' --output text | tr '\t' '\n' | cut -c1-160
done
```

**Lo que dices:**

- Cada servicio escribe JSON con `correlation_id`, `saga_id`, `env`, `service` y `version`.
- El gateway propaga `X-Correlation-Id` en cada llamada, por eso el mismo ID aparece en los 4 log
  groups del ambiente.
- Prefect **audita la consistencia**: cruza la bitácora de sagas con lo que dice cada servicio
  (retenciones sin liberar, bahías retenidas, sagas atascadas).

**Bonus, si hay tiempo (es la demo más fuerte de Prefect):** provocar una compensación fallida →
la auditoría queda en **Failed** → *con-remediacion* → `COMPENSATED`. El guion está en
`docs/07-fase-5-prefect.md`.

---

### 6.4-b · "Cambie una flag en dev sin redesplegar y muestre que el frontend de dev cambia mientras prod sigue intacto"

**Demo:** pon las consolas de dev (:3001) y prod (:3003) **lado a lado**.

1. En dev, apaga *Tarifa dinámica*. El interruptor cambia en ~1 s y la cotización baja de
   US$ 0,68 a US$ 0,45 por kWh.
2. Prod no cambia nada.
3. Vuelve a encenderla.

**Lo que dices:**

- La flag vive en `aegisvolt-flags-dev`, una tabla por ambiente; no está en el código ni en la
  configuración del pod.
- Los servicios la leen con una caché de 5 s.
- El gateway la **empuja** a las consolas por **WebSocket** (suscripción `featureFlags`): por eso
  cambia sin recargar.
- Prod lee **su** tabla, así que es imposible que cambie.
- **No se redesplegó nada:** la versión que muestra la cabecera es la misma.

---

## 3. Preguntas probables fuera del banco

**Arquitectura y SAGA**

1. **¿Por qué orquestación y no coreografía?** El flujo es corto y tiene que ser auditable. Con
   orquestación, el estado vive en un solo lugar (la tabla `sagas`) y el orden de las
   compensaciones es explícito. La coreografía escala mejor con muchos participantes, pero el
   flujo queda repartido en eventos y es más difícil de rastrear.
2. **¿Qué es una SAGA de larga duración?** Es la idea original de Garcia-Molina (1987): una
   transacción larga como secuencia de transacciones locales con compensaciones. Nuestra reserva
   anticipada espera la llegada del vehículo en el estado `AWAITING_ARRIVAL`. Si vence el plazo,
   se compensa por **timeout**.
3. **¿Por qué no ACID entre servicios?** Cada servicio es dueño de su tabla (Database-per-Service);
   una transacción distribuida (2PC) acoplaría y bloquearía. Dentro de un servicio **sí** hay ACID
   local (`TransactWriteItems`); entre servicios hay consistencia eventual.
4. **¿Qué pasa si el orquestador muere a mitad de una saga?** La saga queda en un estado
   intermedio y se ve en la bitácora. La reserva tiene TTL, así que el servicio de reservas libera
   la bahía solo. Prefect detecta `saga_atascada`, y `retryCompensation` la limpia de forma segura.
5. **¿Por qué retener y no cobrar?** El enunciado dice "autorizar retenciones de saldo". Como en
   una gasolinera, se pre-autoriza el estimado y se cobra lo real. Si la carga se interrumpe, se
   cobra solo lo entregado.
6. **¿Por qué la activación del cargador no tiene compensación?** Es el último paso: si tiene
   éxito, la saga terminó. Además, marcar el conector como `CHARGING` es de mejor esfuerzo, porque
   con energía ya entregada compensar sería peor; Prefect lo audita.
7. **¿Qué pasa si dos operadores reservan el mismo conector a la vez?** La condición
   `status = AVAILABLE` es atómica: uno gana y el otro recibe `CONNECTOR_UNAVAILABLE`. Hay una
   prueba que lo cubre.

**Infraestructura**

8. **¿Workspaces o carpetas por ambiente?** La guía exige workspaces. Una sola raíz garantiza que
   los tres ambientes sean idénticos por construcción; lo único que cambia son mapas por ambiente
   (CIDR, retención de logs, flags).
9. **¿Qué diferencia hay entre un VPCE Gateway y uno Interface?**
   - **Gateway** (S3 y DynamoDB): sin costo, agrega una ruta a la tabla de rutas.
   - **Interface:** una ENI con IP privada y DNS privado, con security group y costo por hora.
10. **¿Cómo se evita que dos personas apliquen a la vez?** Con `use_lockfile`: el bloqueo nativo
    de S3 escribe un `.tflock` con `If-None-Match`, así que la segunda escritura falla. Se
    verificó en la prueba F0-1.
11. **¿Por qué hay dos APIs?** La pública (REGIONAL) es la entrada del cliente. La interna
    (PRIVATE) solo es invocable por el VPC Endpoint `execute-api`, gracias a su resource policy.
12. **¿Qué limitaciones tiene Floci?** EKS solo tiene plano de control (los pods corren en
    minikube) y no hay PrivateLink. El código Terraform es el mismo para AWS; cambian solo
    `aws.tfvars` y el backend.

**CI/CD**

13. **¿Cómo se evita saltarse dev?** Con el check `promote-guard`, que solo acepta
    `feature/* → dev`, `dev → test` y `test → prod`.
14. **¿Por qué el `terraform plan` corre en un runner self-hosted?** Necesita el tfstate **real**
    del ambiente destino. Un plan contra un Floci vacío siempre diría "crear todo" y no validaría
    nada.
15. **¿No es inseguro un runner propio en un repo público?** Los PR de forks nunca llegan al
    runner (el job falla a propósito), los PR externos necesitan aprobación, el token es de solo
    lectura y el runner corre sin privilegios.
16. **¿Cómo es la etiqueta de las imágenes?** Es el hash del código. El mismo código produce la
    misma imagen, que se promueve tal cual de dev a prod ("build once").
17. **¿Qué pasa si el canary no recibe tráfico?** Se hace rollback, porque no se promueve lo que no
    se pudo medir. Por eso el script genera tráfico sintético de solo lectura.

**Seguridad**

18. **¿Qué medidas de seguridad hay en los contenedores?** Usuario no root (UID 10001), sistema
    de archivos de solo lectura, sin capabilities, `no-new-privileges`, Pod Security `restricted`,
    sin token de ServiceAccount, imagen base fijada por digest y Trivy en CI.
19. **¿Y en la red?** NetworkPolicy deny-by-default, con Calico para que se aplique de verdad.
20. **¿Y en la API?** Límites de alias, tokens y profundidad; introspección apagada en prod;
    errores enmascarados; token admin comparado en tiempo constante; CSP estricta en la consola; y
    una allowlist de `Origin` en el WebSocket (contra Cross-Site WebSocket Hijacking).
21. **¿Hay autenticación de usuarios?** Quedó fuera del alcance. En producción usaría Cognito con
    un authorizer JWT en API Gateway y un claim por flota.

**Observabilidad**

22. **¿Por qué CloudWatch y Prefect, si ambos observan?** CloudWatch responde **qué pasó** en una
    petición (eventos y métricas). Prefect responde **si el sistema es consistente**: estado
    agregado y auditoría entre tablas.
23. **¿Prefect corrige solo?** No. Audita en modo lectura y la remediación es un deployment a
    demanda que usa la API pública (`retryCompensation`), nunca escribe en las tablas.

**Frontend**

24. **¿Cómo sabe la consola a qué ambiente pertenece?** Se lo dice el gateway con la query
    `environment`; la consola muestra a qué se conectó de verdad. nginx reenvía `/graphql` al
    gateway de su namespace, por lo que la misma imagen sirve a los tres ambientes.
25. **¿Qué pasa si se cae el WebSocket?** La consola pasa a "Sondeo HTTP" cada 3 s y vuelve sola al
    reconectar.

---

## 4. Cómo decir las limitaciones (sin que suenen a excusa)

| Si preguntan | Di |
| --- | --- |
| "¿Esto es AWS real?" | "Es Floci, el emulador que la guía permite. El Terraform es el mismo; para AWS solo cambian `aws.tfvars` y el backend." |
| "¿Dónde están los pods de EKS?" | "El EKS está declarado por ambiente (plano de control en Floci). Los pods corren en minikube con un namespace por ambiente: tres clústeres no caben en la RAM de un equipo." |
| "¿Y el PrivateLink?" | "Está en el código (`enable_privatelink`); Floci no implementa `CreateVpcEndpointServiceConfiguration`, así que en Floci está apagado." |
| "¿El retiro de ingress-nginx?" | "Lo sé; para minikube sirve. La evolución es Gateway API con `HTTPRoute` y pesos, o Argo Rollouts." |

---

## 5. Plan B general

- **Capturas reales:** `docs/evidencias/` tiene la consola de dev y prod, el loader y Prefect.
- **Historial en GitHub:** los PR #1–#25, con checks, planes comentados y resúmenes de canary.
- **Explicación por fase:** cada documento de `docs/0X` tiene la explicación y la salida real.
- **Si una demo falla en vivo:** dilo con calma ("esto es lo que debería verse"), muestra la
  evidencia y explica el mecanismo. Saber **por qué** falló también suma puntos.
