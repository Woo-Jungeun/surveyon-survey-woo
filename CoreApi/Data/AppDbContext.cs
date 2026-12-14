using Microsoft.EntityFrameworkCore;
using CoreApi.Data.Entities;

namespace CoreApi.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }
}
