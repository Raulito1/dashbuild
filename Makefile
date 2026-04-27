.PHONY: up down logs reset psql

up:
	docker-compose -f infra/docker-compose.yml up -d

down:
	docker-compose -f infra/docker-compose.yml down

logs:
	docker-compose -f infra/docker-compose.yml logs -f

reset:
	docker-compose -f infra/docker-compose.yml down -v && make up

psql:
	docker exec -it dashbuild-postgres psql -U dashbuild -d dashbuild
