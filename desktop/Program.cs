using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows;
using System.Reflection;
[assembly:AssemblyTitle("小Y发布工坊")]
[assembly:AssemblyProduct("小Y发布工坊")]
[assembly:AssemblyVersion("1.1.0.0")]

namespace XiaoY {
  // The installed browser is reserved for the workshop. Never use the OS URL handler.
  internal static class Program {
    [STAThread]
    public static int Main(string[] args){
      bool test=args.Length==2 && args[0]=="--self-test";
      string folder=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"desktop-runtime");
      try{
        var start = new ProcessStartInfo {
          FileName=Path.Combine(folder,"node.exe"),WorkingDirectory=folder,
          Arguments="--no-warnings worker.mjs"+(test?" --self-test":""),
          UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,
          StandardErrorEncoding=new UTF8Encoding(false),RedirectStandardInput=true
        };
        foreach(var key in new[]{"NODE_OPTIONS","NODE_PATH","NODE_EXTRA_CA_CERTS","NODE_COMPILE_CACHE","XY_CHROME","XY_TEST_SITE","XIAOY_SMOKE"})
          start.EnvironmentVariables.Remove(key);
        if(test) start.EnvironmentVariables["XIAOY_SMOKE"]=Path.GetFullPath(args[1]);
        using(var child=Process.Start(start)){
          var log=child.StandardError.ReadToEnd();
          child.WaitForExit();
          if(child.ExitCode!=0){
            string message="启动失败。请检查程序、内置浏览器和运行目录。";
            foreach(string line in log.Split('\n'))
              if(line.StartsWith("XIAOY:"))message=line.Substring(6).Trim();
            throw new Exception(test?log:message);
          }
        }
        return 0;
      }catch(Exception error){
        if(test) File.WriteAllText(Path.Combine(args[1],"error.txt"),error.ToString());
        else MessageBox.Show(error.Message,"小Y发布工坊",MessageBoxButton.OK,MessageBoxImage.Error);
        return 1;
      }
    }
  }
}
