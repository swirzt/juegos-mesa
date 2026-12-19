FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY JuegosMesa.slnx Directory.Build.props ./
COPY src/JuegosMesa.Api/JuegosMesa.Api.csproj src/JuegosMesa.Api/

RUN dotnet restore src/JuegosMesa.Api/JuegosMesa.Api.csproj

COPY src/ src/
RUN dotnet publish src/JuegosMesa.Api/JuegosMesa.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ARG APP_VERSION=dev
ARG APP_COMMIT=local
ARG APP_BUILT_AT=""
COPY --from=build /app/publish .
RUN mkdir -p /app/uploads/covers && chown -R $APP_UID:$APP_UID /app/uploads
ENV ASPNETCORE_URLS=http://+:8080 \
    Storage__UploadsPath=/app/uploads \
    APP_VERSION=$APP_VERSION \
    APP_COMMIT=$APP_COMMIT \
    APP_BUILT_AT=$APP_BUILT_AT
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "JuegosMesa.Api.dll"]
