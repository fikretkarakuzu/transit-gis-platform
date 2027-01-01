using MapApp.API.Data;
using MapApp.API.Hubs;
using MapApp.API.Options;
using MapApp.API.Routing;
using MapApp.API.Services;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

// CORS — SignalR için AllowCredentials + açık Origin listesi (AllowAnyOrigin ile birlikte kullanılamaz)
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? new[]
    {
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    };

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendCors", policy =>
        policy.WithOrigins(corsOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials());
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddSignalR();

// JWT doğrulama: [Authorize] endpoint'lerinde Bearer token claim'leri güvenilir şekilde okunur.
// SignalR WebSocket/negotiate isteklerinde access_token query parametresi de kabul edilir.
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!))
        };

        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken)
                    && path.StartsWithSegments("/simulationHub"))
                {
                    context.Token = accessToken;
                }

                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

// PostgreSQL Veritabanı Bağlantısını Servislere Ekleme
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(
        builder.Configuration.GetConnectionString("DefaultConnection"),
        x => x.UseNetTopologySuite()));

// Modüler servis kayıtları — her HTTP isteği için ayrı scope (Scoped)
builder.Services.Configure<GeoServerOptions>(builder.Configuration.GetSection(GeoServerOptions.SectionName));
builder.Services.Configure<OsrmOptions>(builder.Configuration.GetSection(OsrmOptions.SectionName));
builder.Services.AddHttpClient<IGeoServerWfsService, GeoServerWfsService>();
builder.Services.AddHttpClient<IReachabilityAnalysisService, ReachabilityAnalysisService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(60);
});
builder.Services.AddHttpClient<IMultiModalReachabilityService, MultiModalReachabilityService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(180);
});
builder.Services.AddScoped<IGeometryService, GeometryService>();
builder.Services.AddScoped<ISpatialAnalysisService, SpatialAnalysisService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IAdminService, AdminService>();
builder.Services.AddScoped<IPoiService, PoiService>();
builder.Services.AddScoped<ITransportService, TransportService>();
builder.Services.AddScoped<ISuitabilityAnalysisService, SuitabilityAnalysisService>();
builder.Services.AddScoped<ICoverageBlindSpotService, CoverageBlindSpotService>();
builder.Services.AddScoped<ITransitRoutingService, TransitRoutingService>();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseCors("FrontendCors");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<SimulationHub>("/simulationHub");

app.Run();
