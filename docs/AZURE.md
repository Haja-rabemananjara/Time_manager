# Online on one Azure machine

The whole application runs on one virtual machine: `docker-compose.prod.yml`,
plus `docker-compose.azure.yml` which adds Caddy for HTTPS. Images are built on
your PC and sent, so a small machine is enough.

Commands run in Git Bash, from the root of the project. Lines starting with
`az` need the Azure CLI (`winget install Microsoft.AzureCLI`, then `az login`).

> Demo data only. A server on the Internet with the password of the README
> is open to anyone who read it: step 4 asks for another one.

## 1. Create the machine

```bash
NAME=timemanager-primebank          # must be free in the region
REGION=denmarkeast                   # the region must allow the size: see below
SIZE=Standard_B2ats_v2              # 2 vCPU, 1 GB; Standard_B2als_v2 has 4 GB
HOST=$NAME.$REGION.cloudapp.azure.com

az group create --name timemanager --location $REGION
az vm create --resource-group timemanager --name timemanager \
  --image Ubuntu2404 --size $SIZE --storage-sku StandardSSD_LRS --admin-username azureuser \
  --ssh-key-values ~/.ssh/id_ed25519.pub \
  --public-ip-address-dns-name $NAME --custom-data docs/azure-init.yml
az vm open-port --resource-group timemanager --name timemanager --port 80,443
```

A student account is limited twice: by region (portal, *Policy > Assignments*) and
by size inside a region. This lists what is refused, with the reason:

```bash
az vm list-skus -l $REGION --resource-type virtualMachines --size Standard_B2 --all -o table
```

`docs/azure-init.yml` installs Docker and adds 2 GB of swap. Allow a few minutes.

## 2. Settings

Copy `.env.prod.example` to `.env.prod` (never in Git) and fill in:

| Variable | Value |
|---|---|
| `SITE_ADDRESS` | the `HOST` above, without `https://` |
| `DJANGO_ALLOWED_HOSTS` | the same |
| `FRONTEND_URL` | `https://` + the same |
| `DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD` | new random values |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` | those of your `.env` |
| `GUNICORN_WORKERS` | `2` on the 1 GB machine |

In Microsoft Entra ID, *App registrations > Authentication*, add
`https://HOST/redirect.html` to the single-page application addresses.

E-mails need the Mailjet variables; without them nothing is sent.

## 3. Send and start

```bash
PROD="docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.azure.yml"
IMAGES=ghcr.io/epitechmscpropromo2028/time-manager

$PROD build
docker save $IMAGES-backend:latest $IMAGES-frontend:latest | gzip \
  | ssh azureuser@$HOST 'gunzip | sudo docker load'
tar cz docker-compose.prod.yml docker-compose.azure.yml caddy nginx .env.prod \
  | ssh azureuser@$HOST 'mkdir -p app && tar xz -C app && chmod 600 app/.env.prod'
ssh azureuser@$HOST "cd app && sudo $PROD up -d --no-build"
```

Open `https://HOST`. The same commands update the application.

## 4. Demo data

`seed_demo` refuses to run with the production settings. The command below loads
the development settings on purpose, for this one run: use it only on a server
that holds demo data, never next to real employees.

```bash
ssh -t azureuser@$HOST "cd app && read -rsp 'Demo password: ' DEMO_PASSWORD && export DEMO_PASSWORD && \
  sudo --preserve-env=DEMO_PASSWORD $PROD run --rm -e DEMO_PASSWORD -e POSTGRES_HOST=db \
  -e DJANGO_SETTINGS_MODULE=config.settings.dev backend python manage.py seed_demo"
```

## 5. AI assistant

The assistant stays off online until `.env.prod` has a key. Gemini, the default,
cannot be used here for free: Google's terms ask for billing as soon as the
application is open to users in Europe. Online, it runs on Groq's free tier:

1. Create an account on <https://console.groq.com>, then a key in *API Keys*
   (it starts with `gsk_`).
2. In `.env.prod`:

   ```
   ASSISTANT_API_KEY=gsk_...
   ASSISTANT_API_URL=https://api.groq.com/openai/v1
   ASSISTANT_MODEL=openai/gpt-oss-120b
   ```

3. Send the file again (step 3) and run `up -d --no-build`: the backend restarts
   with the key.

What Groq's [terms](https://console.groq.com/docs/legal/services-agreement) and
[data page](https://console.groq.com/docs/your-data) say, read in December 2026:

- The service may be built into an application used by others. Its users must
  be 18 or older, and the terms describe it as "not for consumer use".
- Questions and answers are not used for training, and not kept, except logs
  of up to 30 days to investigate a problem. Servers are in the United States.
- About 100 calls a day on the free tier, for the whole site. One question
  takes 2 to 5 calls, so about twenty questions a day. Beyond that, the
  assistant says the quota is reached until the next day.

`openai/gpt-oss-120b` is the only model that can call tools for which Groq
lists free limits. The limits of your account are on
<https://console.groq.com/settings/limits>.

## 6. Save the credit

```bash
az vm deallocate --resource-group timemanager --name timemanager  # stop paying for the machine
az vm start --resource-group timemanager --name timemanager       # same address, same data
```

The disk and the address are still billed while the machine is stopped.
`az group delete --name timemanager` removes everything, data included.
